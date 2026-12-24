// Pure reducers that apply server events to a draft of the state.
// They follow zulip/zulip's web/src/server_events_dispatch.js,
// message_events.ts and unread.ts (Apache-2.0).

import * as z from "zod/mini";

import {channel_topics_policy_schema, group_setting_value_schema} from "../api/register.ts";
import type {MessageDetails, ServerEvent, UpdateMessageEvent} from "../api/server_events.ts";
import {narrow_place} from "../narrow_place.ts";
import {pm_lookup_key_from_user_ids} from "../people.ts";
import {ROLE_GUEST} from "../user_roles.ts";
import {lower_same, name_key, same_stream_and_topic} from "../util.ts";

import {
    find_channel,
    get_channel_info,
    is_subscribed_channel,
    subscribed_channel,
} from "./channel_info.ts";
import {apply_peer_change, update_subscriber_counts} from "./channel_subscribers.ts";
import {has_loaded_dm, note_dm_conversation} from "./dm_conversations.ts";
import {
    channel_info_of,
    convert_channel,
    convert_channel_folder,
    convert_custom_profile_fields,
    convert_demote_inactive_streams,
    convert_one_time_notices,
    convert_reminder,
    convert_scheduled_message,
    convert_subscription,
    convert_user,
    convert_user_list_style,
    convert_web_channel_default_view,
    convert_web_home_view,
} from "./initial_state.ts";
import {remove_local_echo} from "./local_echoes.ts";
import {
    add_submessage,
    change_content,
    change_place,
    change_reaction,
    move_places,
} from "./message_changes.ts";
import {
    add_to_narrows,
    convert_message,
    in_loaded_range,
    narrows_missing_messages,
    narrows_to_check_on_server,
    note_topic_message,
    refresh_narrows,
    remove_from_narrows,
    remove_topic,
    topic_lost_newest,
} from "./messages.ts";
import type {MessagePlace} from "./narrow_filter.ts";
import {narrow_from_key, place_matches_narrow} from "./narrow_filter.ts";
import {update_presences} from "./presence.ts";
import type {AppState, Channel} from "./types.ts";
import {apply_typing} from "./typing.ts";
import type {UnreadPlace} from "./unread.ts";
import {
    add_unread,
    counts_as_unread_mention,
    mention_kinds_of_flags,
    mention_kinds_of_message,
    remove_all_unreads,
    remove_unread,
    set_unread_channel,
    set_unread_mention,
    unread_place_of,
} from "./unread.ts";
import {
    convert_desktop_icon_count_display,
    convert_mark_read_on_scroll_policy,
    convert_stream_unreads_count_display_policy,
} from "./user_settings.ts";
import {set_user_status} from "./user_status.ts";
import {convert_visibility_policy, set_visibility_policy} from "./user_topics.ts";

export type EventEffects = {
    // Channels whose topic lists may be out of date, because the
    // newest message of one of their topics was deleted or moved.
    stale_topic_channel_ids: Set<number>;
    // Direct message conversations, by pm_lookup_key_from_user_ids(), whose
    // known messages were all deleted. The server may have older ones.
    emptied_dm_conversations: Set<string>;
    // Loaded narrows that now miss messages the client never
    // fetched, such as after those were moved into them, or their
    // channel was unmuted. They have to be fetched again.
    stale_narrow_keys: Set<string>;
    // Loaded narrows that only the server can tell new or changed
    // messages belong to, such as a search, with those messages.
    narrow_match_checks: Map<string, Set<number>>;
    // New messages, and messages whose content was edited, in order:
    // the ones that may notify.
    received_message_ids: number[];
    // The server restarted with a new API feature level, so the
    // client should register again, to load state of the new shape.
    feature_level_changed: boolean;
    // The server asked its web clients to reload: at once, or, as
    // after an upgrade, when the user is idle.
    reload_requested: "at_once" | "when_idle" | undefined;
};

function check_on_server(draft: AppState, message_ids: number[], effects: EventEffects): void {
    for (const [key, ids] of narrows_to_check_on_server(draft, message_ids)) {
        const pending = effects.narrow_match_checks.get(key) ?? new Set();
        for (const id of ids) {
            pending.add(id);
        }
        effects.narrow_match_checks.set(key, pending);
    }
}

type EventOf<T extends ServerEvent["type"]> = Extract<ServerEvent, {type: T}>;

function apply_message(draft: AppState, event: EventOf<"message">, effects: EventEffects): void {
    const message = convert_message(event.message, event.flags);
    if (event.local_message_id !== undefined) {
        // Our own message, sent with this local id. Replace the local
        // echo, unless the send response already did.
        const local_id = Number.parseFloat(event.local_message_id);
        if (draft.messages[local_id]?.is_local_echo === true) {
            remove_local_echo(draft, local_id);
        }
    }
    const existing = draft.messages[message.id];
    if (existing === undefined) {
        draft.messages[message.id] = message;
    } else {
        // Such as an echo the send response already confirmed. Assign
        // the leaves, so readers of unchanged ones do not run again.
        Object.assign(existing, message);
    }
    add_to_narrows(draft, message);
    check_on_server(draft, [message.id], effects);
    if (message.type === "stream") {
        note_topic_message(draft, message.stream_id, message.topic, message.id);
    } else {
        note_dm_conversation(draft, message.recipient_ids, message.id);
    }
    if (!message.is_read) {
        const place = unread_place_of(message, draft.current_user_id);
        add_unread(draft, message.id, place);
        set_unread_mention(
            draft,
            message.id,
            counts_as_unread_mention(draft, place, mention_kinds_of_flags(event.flags)),
        );
    }
    effects.received_message_ids.push(message.id);
}

export function apply_move(
    draft: AppState,
    event: UpdateMessageEvent,
    effects: EventEffects,
): void {
    const places = move_places(event);
    if (places === undefined) {
        return;
    }
    const {stream_id: old_stream_id, topic: orig_topic} = places.from;
    const {stream_id: new_stream_id, topic: new_topic} = places.to;
    for (const message_id of event.message_ids) {
        const message = draft.messages[message_id];
        if (message !== undefined) {
            change_place(message, event);
        }
        if (draft.unread_channel_messages[message_id] !== undefined) {
            set_unread_channel(draft, message_id, {stream_id: new_stream_id, topic: new_topic});
        }
    }

    const only_case_changed = same_stream_and_topic(
        {stream_id: new_stream_id, topic: new_topic},
        {stream_id: old_stream_id, topic: orig_topic},
    );
    if (only_case_changed) {
        const summary = draft.topics[old_stream_id]?.find((topic) =>
            lower_same(topic.topic, orig_topic),
        );
        if (summary !== undefined) {
            summary.topic = new_topic;
        }
        return;
    }

    if (event.propagate_mode === "change_all") {
        remove_topic(draft, old_stream_id, orig_topic);
    } else if (topic_lost_newest(draft, old_stream_id, orig_topic, event.message_ids)) {
        effects.stale_topic_channel_ids.add(old_stream_id);
    }
    note_topic_message(draft, new_stream_id, new_topic, Math.max(...event.message_ids));
    refresh_narrows(draft, event.message_ids);
    check_on_server(draft, event.message_ids, effects);
    const place = {type: "stream" as const, stream_id: new_stream_id, topic: new_topic};
    for (const key of narrows_missing_messages(draft, place, event.message_ids)) {
        effects.stale_narrow_keys.add(key);
    }
}

function note_move_of_unloaded_messages(draft: AppState, event: UpdateMessageEvent): void {
    const places = move_places(event);
    if (
        places !== undefined &&
        event.message_ids.some((message_id) => draft.messages[message_id] === undefined)
    ) {
        draft.moves_of_unloaded_messages.push({
            message_ids: [...event.message_ids],
            channel_id: places.to.stream_id,
            topic: places.to.topic,
        });
    }
}

function apply_update_message(
    draft: AppState,
    event: UpdateMessageEvent,
    effects: EventEffects,
): void {
    set_unread_mention(
        draft,
        event.message_id,
        counts_as_unread_mention(
            draft,
            draft.unread_channel_messages[event.message_id],
            mention_kinds_of_flags(event.flags),
        ),
    );
    const message = draft.messages[event.message_id];
    if (message !== undefined) {
        change_content(message, event);
        if (event.rendered_content !== undefined) {
            // An edit can add a mention.
            effects.received_message_ids.push(message.id);
        }
        // An edit can add or remove a mention or a link.
        refresh_narrows(draft, [message.id]);
    }
    if (event.subject !== undefined || event.new_stream_id !== undefined) {
        note_move_of_unloaded_messages(draft, event);
        apply_move(draft, event, effects);
    } else if (event.rendered_content !== undefined) {
        // An edit can change whether the message matches a search.
        check_on_server(draft, [event.message_id], effects);
    }
}

function apply_delete_message(
    draft: AppState,
    event: EventOf<"delete_message">,
    effects: EventEffects,
): void {
    if (
        event.stream_id !== undefined &&
        event.topic !== undefined &&
        topic_lost_newest(draft, event.stream_id, event.topic, event.message_ids)
    ) {
        effects.stale_topic_channel_ids.add(event.stream_id);
    }
    const dm_conversations = new Set<string>();
    for (const message_id of event.message_ids) {
        const message = draft.messages[message_id];
        if (message?.type === "private") {
            dm_conversations.add(
                pm_lookup_key_from_user_ids(message.recipient_ids, draft.current_user_id),
            );
        }
        if (event.stream_id !== undefined && event.topic !== undefined) {
            draft.topics_of_deleted_messages[message_id] = {
                channel_id: event.stream_id,
                topic: event.topic,
            };
        }
        remove_unread(draft, message_id);
        set_starred(draft, message_id, false);
        Reflect.deleteProperty(draft.messages, message_id);
    }
    remove_from_narrows(draft, new Set(event.message_ids));
    for (const key of dm_conversations) {
        if (!has_loaded_dm(draft, key)) {
            Reflect.deleteProperty(draft.recent_dm_conversations, key);
            effects.emptied_dm_conversations.add(key);
        }
    }
}

function apply_reaction(draft: AppState, event: EventOf<"reaction">): void {
    const message = draft.messages[event.message_id];
    if (message === undefined) {
        return;
    }
    change_reaction(message, event);
    refresh_narrows(draft, [message.id]);
}

// As starred_messages.ts, the set of starred messages, which
// includes messages that are not loaded.
function set_starred(draft: AppState, message_id: number, is_starred: boolean): void {
    const was_starred = draft.starred_message_ids[message_id] !== undefined;
    if (is_starred && !was_starred) {
        draft.starred_message_ids[message_id] = true;
        draft.starred_message_count += 1;
    } else if (!is_starred && was_starred) {
        Reflect.deleteProperty(draft.starred_message_ids, message_id);
        draft.starred_message_count -= 1;
    }
}

function apply_submessage(draft: AppState, event: EventOf<"submessage">): void {
    const message = draft.messages[event.message_id];
    if (message !== undefined) {
        add_submessage(message, event);
    }
}

// Where a message marked as unread is, or null if the client cannot
// tell.
function unread_place_from_details(
    draft: AppState,
    message_id: number,
    details: MessageDetails | undefined,
): UnreadPlace | null {
    const detail = details?.[String(message_id)];
    if (detail !== undefined) {
        return detail.type === "stream"
            ? {stream_id: detail.stream_id, topic: detail.topic}
            : {conversation: pm_lookup_key_from_user_ids(detail.user_ids, draft.current_user_id)};
    }
    const message = draft.messages[message_id];
    return message === undefined ? null : unread_place_of(message, draft.current_user_id);
}

// Messages starred elsewhere that the client never fetched belong in
// the loaded views of starred messages, which have to be fetched
// again, as the web app's update_views_filtered_on_message_property
// fetches such messages.
function find_unloaded_starred(
    draft: AppState,
    message_ids: number[],
    effects: EventEffects,
): void {
    const unloaded = message_ids.filter((id) => draft.messages[id] === undefined);
    for (const [key, narrow_messages] of Object.entries(draft.narrows)) {
        const narrow = narrow_from_key(key, draft.current_user_id);
        const shows_starred =
            narrow?.kind === "starred" ||
            (narrow?.kind === "filter" &&
                narrow.terms.some(
                    (term) => term.operator === "is" && term.operand === "starred" && !term.negated,
                ));
        if (shows_starred && unloaded.some((id) => in_loaded_range(narrow_messages, id))) {
            effects.stale_narrow_keys.add(key);
        }
    }
}

function apply_update_message_flags(
    draft: AppState,
    event: EventOf<"update_message_flags">,
    effects: EventEffects,
): void {
    if (event.flag === "hide_link_previews") {
        for (const message_id of event.messages) {
            const message = draft.messages[message_id];
            if (message !== undefined) {
                message.hide_link_previews = event.op === "add";
            }
        }
        return;
    }
    if (event.flag === "collapsed") {
        for (const message_id of event.messages) {
            const message = draft.messages[message_id];
            if (message !== undefined) {
                message.is_collapsed = event.op === "add";
            }
        }
        return;
    }
    if (event.flag === "read") {
        if (event.op === "add") {
            if (event.all) {
                remove_all_unreads(draft);
            }
            for (const message_id of event.messages) {
                remove_unread(draft, message_id);
            }
            // For "is:unread", as the web app's
            // update_views_filtered_on_message_property.
            refresh_narrows(draft, event.messages);
            return;
        }
        for (const message_id of event.messages) {
            const place = unread_place_from_details(draft, message_id, event.message_details);
            if (place === null) {
                continue;
            }
            add_unread(draft, message_id, place);
            // As the web app's process_unread_messages_event, which
            // takes a mention of a message it has not loaded as
            // personal, since the details do not say.
            const message = draft.messages[message_id];
            const mentioned = event.message_details?.[String(message_id)]?.mentioned;
            const kinds =
                message === undefined
                    ? {direct: mentioned === true, wildcard: false}
                    : mention_kinds_of_message(message);
            set_unread_mention(draft, message_id, counts_as_unread_mention(draft, place, kinds));
            if ("stream_id" in place) {
                note_topic_message(draft, place.stream_id, place.topic, message_id);
            }
        }
        refresh_narrows(draft, event.messages);
    } else if (event.flag === "starred") {
        for (const message_id of event.messages) {
            set_starred(draft, message_id, event.op === "add");
            const message = draft.messages[message_id];
            if (message !== undefined) {
                message.is_starred = event.op === "add";
            }
        }
        refresh_narrows(draft, event.messages);
        if (event.op === "add") {
            find_unloaded_starred(draft, event.messages, effects);
        }
    }
}

// The loaded narrows that show a conversation.
function narrows_showing(draft: AppState, place: MessagePlace): string[] {
    return Object.keys(draft.narrows).filter((key) => {
        const narrow = narrow_from_key(key, draft.current_user_id);
        return narrow !== undefined && place_matches_narrow(place, narrow, draft);
    });
}

// Makes a change to whether a topic, or a channel's topics without a
// policy of their own, are muted or followed. The loaded messages that
// leave a narrow by it, such as the combined feed or the followed
// topics, are taken out, and those that join it put in. Such a narrow
// may miss their other messages, so it is fetched again, as the web
// app's update_current_view_for_topic_visibility.
function change_visibility(
    draft: AppState,
    channel_id: number,
    topic: string | undefined,
    change: () => void,
    effects: EventEffects,
): void {
    // No topic has a line break in its name, so this has no policy.
    const place: MessagePlace = {type: "stream", stream_id: channel_id, topic: topic ?? "\n"};
    const narrows_before = new Set(narrows_showing(draft, place));
    change();
    const message_ids = Object.values(draft.messages)
        .filter(
            (message) =>
                message.type === "stream" &&
                message.stream_id === channel_id &&
                (topic === undefined || lower_same(message.topic, topic)),
        )
        .map((message) => message.id);
    refresh_narrows(draft, message_ids);
    for (const key of narrows_showing(draft, place)) {
        if (!narrows_before.has(key)) {
            effects.stale_narrow_keys.add(key);
        }
    }
}

// Muting a channel takes its messages out of the combined feed,
// except those of unmuted and followed topics. Unmuting puts back
// those of topics that are not muted.
function set_channel_muted(
    draft: AppState,
    channel: Channel,
    is_muted: boolean,
    effects: EventEffects,
): void {
    if (channel.is_muted === is_muted) {
        return;
    }
    change_visibility(
        draft,
        channel.stream_id,
        undefined,
        () => {
            channel.is_muted = is_muted;
        },
        effects,
    );
}

function apply_subscription(
    draft: AppState,
    event: EventOf<"subscription">,
    effects: EventEffects,
): void {
    switch (event.op) {
        case "add":
            for (const subscription of event.subscriptions) {
                const channel = convert_subscription(subscription);
                channel.is_newly_subscribed = true;
                // The list of subscribers, where sent, is newer than
                // the count.
                if (subscription.subscribers !== undefined) {
                    channel.subscriber_count = subscription.subscribers.length;
                }
                Reflect.deleteProperty(draft.unsubscribed_channels, subscription.stream_id);
                if (channel.is_archived) {
                    draft.archived_channels[subscription.stream_id] = channel;
                    continue;
                }
                if (draft.channels[subscription.stream_id] === undefined) {
                    // Messages sent before did not come with events.
                    for (const key of channel_narrow_keys(draft, subscription.stream_id)) {
                        effects.stale_narrow_keys.add(key);
                    }
                }
                draft.channels[subscription.stream_id] = channel;
                if (draft.topics[subscription.stream_id] === undefined) {
                    draft.topics[subscription.stream_id] = [];
                    // A fetch before the subscription kept nothing.
                    Reflect.deleteProperty(draft.fetched_topics, subscription.stream_id);
                }
            }
            apply_peer_change(
                draft,
                event.subscriptions.map(({stream_id}) => stream_id),
                [draft.current_user_id],
                true,
            );
            return;
        case "remove": {
            const stream_ids = event.subscriptions.map(({stream_id}) => stream_id);
            for (const stream_id of stream_ids) {
                const channel = draft.channels[stream_id];
                if (channel !== undefined) {
                    draft.unsubscribed_channels[stream_id] = channel_info_of(channel);
                }
                const archived = draft.archived_channels[stream_id];
                if (archived !== undefined && is_subscribed_channel(archived)) {
                    draft.archived_channels[stream_id] = channel_info_of(archived);
                }
                Reflect.deleteProperty(draft.channels, stream_id);
                Reflect.deleteProperty(draft.topics, stream_id);
                Reflect.deleteProperty(draft.fetched_topics, stream_id);
            }
            update_subscriber_counts(draft, stream_ids, [draft.current_user_id], false);
            apply_peer_change(draft, stream_ids, [draft.current_user_id], false);
            return;
        }
        case "peer_add":
        case "peer_remove":
            update_subscriber_counts(
                draft,
                event.stream_ids,
                event.user_ids,
                event.op === "peer_add",
            );
            apply_peer_change(draft, event.stream_ids, event.user_ids, event.op === "peer_add");
            return;
    }
    const channel = subscribed_channel(draft, event.stream_id);
    if (channel === undefined) {
        return;
    }
    const string_value = z.string().safeParse(event.value);
    const boolean_value = z.boolean().safeParse(event.value);
    const notification_value = z.nullable(z.boolean()).safeParse(event.value);
    if (event.property === "color" && string_value.success) {
        channel.color = string_value.data;
    } else if (notification_value.success) {
        switch (event.property) {
            case "desktop_notifications":
            case "audible_notifications":
            case "push_notifications":
            case "email_notifications":
            case "wildcard_mentions_notify":
                channel[event.property] = notification_value.data;
                return;
        }
    }
    if (boolean_value.success) {
        switch (event.property) {
            case "is_muted":
                set_channel_muted(draft, channel, boolean_value.data, effects);
                break;
            case "pin_to_top":
                channel.pin_to_top = boolean_value.data;
                break;
        }
    }
}

// The loaded narrows of a channel, its topics and searches in it.
function channel_narrow_keys(draft: AppState, channel_id: number): string[] {
    return Object.keys(draft.narrows).filter(
        (key) =>
            narrow_place(narrow_from_key(key, draft.current_user_id)).channel_id === channel_id,
    );
}

// As Zulip, once the user may no longer see a channel, such as after
// they were removed from a private one, its messages go too.
function forget_channel_messages(draft: AppState, channel_id: number): void {
    const message_ids = Object.values(draft.messages)
        .filter((message) => message.type === "stream" && message.stream_id === channel_id)
        .map((message) => message.id);
    for (const message_id of message_ids) {
        remove_unread(draft, message_id);
        Reflect.deleteProperty(draft.messages, message_id);
    }
    remove_from_narrows(draft, new Set(message_ids));
    for (const key of channel_narrow_keys(draft, channel_id)) {
        const narrow_messages = draft.narrows[key];
        if (narrow_messages !== undefined) {
            // There is nothing more to load.
            narrow_messages.found_oldest = true;
            narrow_messages.found_newest = true;
        }
    }
}

// Archives or unarchives a channel, which the rest of the client
// then no longer sees, or sees again.
function set_channel_archived(draft: AppState, stream_id: number, is_archived: boolean): void {
    if (is_archived) {
        const channel = get_channel_info(draft, stream_id);
        if (channel === undefined) {
            return;
        }
        channel.is_archived = true;
        draft.archived_channels[stream_id] = channel;
        Reflect.deleteProperty(draft.channels, stream_id);
        Reflect.deleteProperty(draft.unsubscribed_channels, stream_id);
        Reflect.deleteProperty(draft.topics, stream_id);
        Reflect.deleteProperty(draft.fetched_topics, stream_id);
        return;
    }
    const channel = draft.archived_channels[stream_id];
    if (channel === undefined) {
        return;
    }
    channel.is_archived = false;
    Reflect.deleteProperty(draft.archived_channels, stream_id);
    if (is_subscribed_channel(channel)) {
        draft.channels[stream_id] = channel;
        draft.topics[stream_id] ??= [];
    } else {
        draft.unsubscribed_channels[stream_id] = channel;
    }
}

function apply_stream(draft: AppState, event: EventOf<"stream">): void {
    if (event.op === "create") {
        for (const stream of event.streams) {
            if (draft.channels[stream.stream_id] !== undefined) {
                continue;
            }
            if (stream.is_archived) {
                draft.archived_channels[stream.stream_id] ??= convert_channel(stream);
            } else {
                draft.unsubscribed_channels[stream.stream_id] = convert_channel(stream);
            }
        }
        return;
    }
    if (event.op === "delete") {
        for (const stream_id of event.stream_ids) {
            forget_channel_messages(draft, stream_id);
            Reflect.deleteProperty(draft.channels, stream_id);
            Reflect.deleteProperty(draft.unsubscribed_channels, stream_id);
            Reflect.deleteProperty(draft.archived_channels, stream_id);
            Reflect.deleteProperty(draft.topics, stream_id);
            Reflect.deleteProperty(draft.fetched_topics, stream_id);
            Reflect.deleteProperty(draft.channel_subscribers, stream_id);
            for (const subscriptions of Object.values(draft.user_subscriptions)) {
                Reflect.deleteProperty(subscriptions.subscribed, stream_id);
            }
        }
        return;
    }
    const string_value = z.string().safeParse(event.value);
    const boolean_value = z.boolean().safeParse(event.value);
    if (event.property === "is_archived" && boolean_value.success) {
        set_channel_archived(draft, event.stream_id, boolean_value.data);
        return;
    }
    const channel = find_channel(draft, event.stream_id);
    if (channel === undefined) {
        return;
    }
    const group_setting = group_setting_value_schema.safeParse(event.value);
    const nullable_number = z.nullable(z.number()).safeParse(event.value);
    if (string_value.success) {
        switch (event.property) {
            case "name":
                draft.channel_ids_by_old_name[name_key(channel.name)] = channel.stream_id;
                channel.name = string_value.data;
                break;
            case "description":
                channel.description = string_value.data;
                break;
        }
    } else if (boolean_value.success) {
        switch (event.property) {
            case "invite_only":
                channel.invite_only = boolean_value.data;
                break;
            case "is_web_public":
                channel.is_web_public = boolean_value.data;
                break;
            case "is_recently_active":
                channel.is_recently_active = boolean_value.data;
                break;
            case "history_public_to_subscribers":
                channel.history_public_to_subscribers = boolean_value.data;
                break;
            case "default_push_notifications":
                channel.default_push_notifications = boolean_value.data;
                break;
        }
    } else if (group_setting.success) {
        switch (event.property) {
            case "can_subscribe_group":
            case "can_add_subscribers_group":
            case "can_administer_channel_group":
            case "can_move_messages_out_of_channel_group":
            case "can_move_messages_within_channel_group":
            case "can_delete_any_message_group":
            case "can_delete_own_message_group":
            case "can_send_message_group":
            case "can_remove_subscribers_group":
            case "can_resolve_topics_group":
            case "can_create_topic_group":
                channel[event.property] = group_setting.data;
                break;
        }
    }
    if (nullable_number.success) {
        switch (event.property) {
            case "folder_id":
                channel.folder_id = nullable_number.data;
                break;
            case "message_retention_days":
                channel.message_retention_days = nullable_number.data;
                break;
        }
    }
    if (event.is_web_public !== undefined) {
        channel.is_web_public = event.is_web_public;
    }
    if (event.history_public_to_subscribers !== undefined) {
        channel.history_public_to_subscribers = event.history_public_to_subscribers;
    }
    if (event.rendered_description !== undefined) {
        channel.rendered_description = event.rendered_description;
    }
    const topics_policy = channel_topics_policy_schema.safeParse(event.value);
    if (event.property === "topics_policy" && topics_policy.success) {
        channel.topics_policy = topics_policy.data;
    }
    if (event.property === "default_code_block_language" && typeof event.value === "string") {
        channel.default_code_block_language = event.value;
    }
}

function apply_channel_folder(draft: AppState, event: EventOf<"channel_folder">): void {
    switch (event.op) {
        case "add":
            draft.channel_folders[event.channel_folder.id] = convert_channel_folder(
                event.channel_folder,
            );
            return;
        case "update": {
            const folder = draft.channel_folders[event.channel_folder_id];
            if (folder === undefined) {
                return;
            }
            if (event.data.name !== undefined) {
                folder.name = event.data.name;
            }
            if (event.data.is_archived !== undefined) {
                folder.is_archived = event.data.is_archived;
            }
            return;
        }
        case "reorder":
            for (const [order, folder_id] of event.order.entries()) {
                const folder = draft.channel_folders[folder_id];
                if (folder !== undefined) {
                    folder.order = order;
                }
            }
    }
}

function apply_realm_user(draft: AppState, event: EventOf<"realm_user">): void {
    switch (event.op) {
        case "add":
            draft.users[event.person.user_id] = convert_user(event.person, true);
            return;
        case "remove":
            Reflect.deleteProperty(draft.users, event.person.user_id);
            return;
    }
    const person = event.person;
    const user = draft.users[person.user_id];
    if (user === undefined) {
        return;
    }
    if (person.full_name !== undefined) {
        user.full_name = person.full_name;
    }
    // The user's API email changed. Messages keep the sender_email
    // they were sent with, as the server does not update it.
    if (person.new_email !== undefined) {
        user.email = person.new_email;
    }
    if (person.avatar_url !== undefined) {
        user.avatar_url = person.avatar_url;
    }
    if (person.avatar_version !== undefined) {
        user.avatar_version = person.avatar_version;
    }
    if (person.is_active !== undefined) {
        user.is_active = person.is_active;
        // As the web app, since the server sends no event for it. It does
        // send one that adds a reactivated user to their groups again.
        if (!person.is_active) {
            for (const group of Object.values(draft.user_groups)) {
                if (group.members.includes(person.user_id)) {
                    group.members = group.members.filter((id) => id !== person.user_id);
                }
            }
        }
    }
    if (person.role !== undefined) {
        user.role = person.role;
        user.is_guest = person.role === ROLE_GUEST;
    }
    if (person.delivery_email !== undefined) {
        user.delivery_email = person.delivery_email;
    }
    if (person.timezone !== undefined) {
        user.timezone = person.timezone;
    }
    if (person.bot_owner_id !== undefined) {
        user.bot_owner_id = person.bot_owner_id;
    }
    if (person.is_imported_stub !== undefined) {
        user.is_imported_stub = person.is_imported_stub;
    }
    const field = person.custom_profile_field;
    if (field !== undefined) {
        if (field.value === null) {
            Reflect.deleteProperty(user.profile_data, field.id);
        } else {
            user.profile_data[field.id] = {
                value: field.value,
                rendered_value: field.rendered_value ?? null,
            };
        }
    }
    // Loaded messages carry their sender's name and avatar.
    for (const message of Object.values(draft.messages)) {
        if (message.sender_id === person.user_id) {
            message.sender_full_name = user.full_name;
            message.avatar_url = user.avatar_url;
        }
    }
}

// The realm settings that come in either kind of realm event, by
// their name in the event, without the "realm_" prefix.
function apply_realm_setting(draft: AppState, property: string, value: unknown): void {
    const group_setting = group_setting_value_schema.safeParse(value);
    const language = z.string().safeParse(value);
    const enabled = z.boolean().safeParse(value);
    const limit_seconds = z.nullable(z.number()).safeParse(value);
    const history_policy = z.enum(["all", "moves", "none"]).safeParse(value);
    const days = z.number().safeParse(value);
    switch (property) {
        case "waiting_period_threshold":
            if (days.success) {
                draft.realm.realm_waiting_period_threshold = days.data;
            }
            break;
        case "message_edit_history_visibility_policy":
            if (history_policy.success) {
                draft.realm.realm_message_edit_history_visibility_policy = history_policy.data;
            }
            break;
        // Servers from feature level 358 send the policy, and may
        // still send this inexact boolean beside it.
        case "allow_edit_history":
            if (enabled.success && draft.realm.zulip_feature_level < 358) {
                draft.realm.realm_message_edit_history_visibility_policy = enabled.data
                    ? "all"
                    : "none";
            }
            break;
        case "allow_message_editing":
            if (enabled.success) {
                draft.realm.realm_allow_message_editing = enabled.data;
            }
            break;
        case "message_content_edit_limit_seconds":
        case "message_content_delete_limit_seconds":
        case "move_messages_within_stream_limit_seconds":
        case "move_messages_between_streams_limit_seconds":
            if (limit_seconds.success) {
                draft.realm[`realm_${property}`] = limit_seconds.data;
            }
            break;
        case "can_delete_any_message_group":
        case "can_delete_own_message_group":
        case "can_move_messages_between_channels_group":
        case "can_move_messages_between_topics_group":
        case "can_resolve_topics_group":
        case "can_create_groups":
        case "can_invite_users_group":
        case "create_multiuse_invite_group":
        case "can_access_all_users_group":
            if (group_setting.success) {
                draft.realm[`realm_${property}`] = group_setting.data;
            }
            break;
        case "welcome_message_custom_text":
            if (language.success) {
                draft.realm.realm_welcome_message_custom_text = language.data;
            }
            break;
        case "default_code_block_language":
            if (language.success) {
                draft.realm.realm_default_code_block_language = language.data;
            }
            break;
        case "can_mention_many_users_group":
        case "can_add_subscribers_group":
            if (group_setting.success) {
                draft.realm[`realm_${property}`] = group_setting.data;
            }
            break;
        case "enable_guest_user_dm_warning":
            if (enabled.success) {
                draft.realm.realm_enable_guest_user_dm_warning = enabled.data;
            }
            break;
        case "direct_message_permission_group":
            if (group_setting.success) {
                draft.realm.realm_direct_message_permission_group = group_setting.data;
            }
            break;
        case "direct_message_initiator_group":
            if (group_setting.success) {
                draft.realm.realm_direct_message_initiator_group = group_setting.data;
            }
            break;
        case "can_create_public_channel_group":
            if (group_setting.success) {
                draft.realm.realm_can_create_public_channel_group = group_setting.data;
            }
            break;
        case "can_create_private_channel_group":
            if (group_setting.success) {
                draft.realm.realm_can_create_private_channel_group = group_setting.data;
            }
            break;
        case "can_create_web_public_channel_group":
            if (group_setting.success) {
                draft.realm.realm_can_create_web_public_channel_group = group_setting.data;
            }
            break;
        case "can_manage_all_groups":
            if (group_setting.success) {
                draft.realm.realm_can_manage_all_groups = group_setting.data;
            }
            break;
        case "enable_spectator_access":
            if (enabled.success) {
                draft.realm.realm_enable_spectator_access = enabled.data;
            }
            break;
        case "enable_read_receipts":
            if (enabled.success) {
                draft.realm.realm_enable_read_receipts = enabled.data;
            }
            break;
        case "name": {
            const name = z.string().safeParse(value);
            if (name.success) {
                draft.realm.realm_name = name.data;
            }
            break;
        }
        case "enable_guest_user_indicator":
            if (enabled.success) {
                draft.realm.realm_enable_guest_user_indicator = enabled.data;
            }
            break;
        case "presence_disabled":
            if (enabled.success) {
                draft.realm.realm_presence_disabled = enabled.data;
            }
            break;
        case "topics_policy": {
            const topics_policy = z
                .enum(["allow_empty_topic", "disable_empty_topic"])
                .safeParse(value);
            if (topics_policy.success) {
                draft.realm.realm_topics_policy = topics_policy.data;
            }
            break;
        }
        // Before feature level 453, giphy_rating.
        case "gif_rating_policy":
        case "giphy_rating": {
            const rating = z.number().safeParse(value);
            if (rating.success) {
                draft.realm.realm_gif_rating_policy = rating.data;
            }
            break;
        }
    }
}

function apply_realm(draft: AppState, event: EventOf<"realm">): void {
    if (event.op === "update") {
        apply_realm_setting(draft, event.property, event.value);
        return;
    }
    // The session ends on it; see session.ts.
    if (event.op === "deactivated") {
        return;
    }
    if (event.property === "default") {
        for (const [property, value] of Object.entries(event.data)) {
            apply_realm_setting(draft, property, value);
        }
    }
    const icon_url = z.string().safeParse(event.data["icon_url"]);
    if (icon_url.success) {
        draft.realm.realm_icon_url = icon_url.data;
    }
    // Converting a demo organization to a permanent one clears its
    // deletion date.
    if ("demo_organization_scheduled_deletion_date" in event.data) {
        const deletion_date = z
            .nullable(z.number())
            .safeParse(event.data["demo_organization_scheduled_deletion_date"]);
        if (deletion_date.success) {
            draft.realm.demo_organization_scheduled_deletion_date = deletion_date.data ?? undefined;
        }
    }
    // From feature level 306.
    const max_file_upload_size_mib = z.number().safeParse(event.data["max_file_upload_size_mib"]);
    if (max_file_upload_size_mib.success) {
        draft.realm.max_file_upload_size_mib = max_file_upload_size_mib.data;
    }
}

// As the web app's navigation_views. A field the update leaves null
// does not change.
function apply_navigation_view(draft: AppState, event: EventOf<"navigation_view">): void {
    switch (event.op) {
        case "add":
            draft.navigation_views[event.navigation_view.fragment] = event.navigation_view;
            break;
        case "update": {
            const view = draft.navigation_views[event.fragment];
            if (view === undefined) {
                break;
            }
            if (event.data.is_pinned !== undefined && event.data.is_pinned !== null) {
                view.is_pinned = event.data.is_pinned;
            }
            if (event.data.name !== undefined && event.data.name !== null) {
                view.name = event.data.name;
            }
            break;
        }
        case "remove":
            Reflect.deleteProperty(draft.navigation_views, event.fragment);
            break;
    }
}

function apply_realm_emoji(draft: AppState, event: EventOf<"realm_emoji">): void {
    switch (event.op) {
        case "add":
            draft.realm_emoji[event.emoji.id] = event.emoji;
            break;
        case "update_one": {
            const emoji = draft.realm_emoji[event.emoji_id];
            if (emoji !== undefined && event.data.deactivated !== undefined) {
                emoji.deactivated = event.data.deactivated;
            }
            break;
        }
        case "update":
            draft.realm_emoji = event.realm_emoji;
            break;
    }
}

// The group settings of user groups that update events change.
const user_group_settings = [
    "can_mention_group",
    "can_manage_group",
    "can_add_members_group",
    "can_remove_members_group",
    "can_join_group",
    "can_leave_group",
] as const;

function apply_user_group(draft: AppState, event: EventOf<"user_group">): void {
    if (event.op === "add") {
        draft.user_groups[event.group.id] = event.group;
        return;
    }
    if (event.op === "remove") {
        Reflect.deleteProperty(draft.user_groups, event.group_id);
        return;
    }
    const group = draft.user_groups[event.group_id];
    if (group === undefined) {
        return;
    }
    switch (event.op) {
        case "update": {
            const {name, description, deactivated} = event.data;
            if (name !== undefined) {
                group.name = name;
            }
            if (description !== undefined) {
                group.description = description;
            }
            if (deactivated !== undefined) {
                group.deactivated = deactivated;
            }
            for (const setting of user_group_settings) {
                const value = event.data[setting];
                if (value !== undefined) {
                    group[setting] = value;
                }
            }
            break;
        }
        case "add_members":
            group.members.push(...event.user_ids.filter((id) => !group.members.includes(id)));
            break;
        case "remove_members":
            group.members = group.members.filter((id) => !event.user_ids.includes(id));
            break;
        case "add_subgroups":
            group.direct_subgroup_ids.push(
                ...event.direct_subgroup_ids.filter(
                    (id) => !group.direct_subgroup_ids.includes(id),
                ),
            );
            break;
        case "remove_subgroups":
            group.direct_subgroup_ids = group.direct_subgroup_ids.filter(
                (id) => !event.direct_subgroup_ids.includes(id),
            );
            break;
    }
}

function apply_user_settings(draft: AppState, event: EventOf<"user_settings">): void {
    switch (event.property) {
        case "emojiset":
        case "notification_sound": {
            const string_value = z.string().safeParse(event.value);
            if (string_value.success) {
                draft.user_settings[event.property] = string_value.data;
            }
            return;
        }
        case "web_home_view": {
            const view = z.string().safeParse(event.value);
            if (view.success) {
                draft.user_settings.web_home_view = convert_web_home_view(view.data);
            }
            return;
        }
        case "default_language": {
            const language = z.string().safeParse(event.value);
            if (language.success) {
                draft.user_settings.default_language = language.data;
            }
            return;
        }
        case "demote_inactive_streams": {
            const code = z.number().safeParse(event.value);
            if (code.success) {
                draft.user_settings.demote_inactive_streams = convert_demote_inactive_streams(
                    code.data,
                );
            }
            return;
        }
        // A value from a newer server that the client does not know
        // leaves the setting as it was.
        case "web_mark_read_on_scroll_policy": {
            const code = z.number().safeParse(event.value);
            const policy = code.success ? convert_mark_read_on_scroll_policy(code.data) : undefined;
            if (policy !== undefined) {
                draft.user_settings.web_mark_read_on_scroll_policy = policy;
            }
            return;
        }
        case "web_stream_unreads_count_display_policy": {
            const code = z.number().safeParse(event.value);
            const policy = code.success
                ? convert_stream_unreads_count_display_policy(code.data)
                : undefined;
            if (policy !== undefined) {
                draft.user_settings.web_stream_unreads_count_display_policy = policy;
            }
            return;
        }
        case "desktop_icon_count_display": {
            const code = z.number().safeParse(event.value);
            const display = code.success
                ? convert_desktop_icon_count_display(code.data)
                : undefined;
            if (display !== undefined) {
                draft.user_settings.desktop_icon_count_display = display;
            }
            return;
        }
        case "user_list_style": {
            const code = z.number().safeParse(event.value);
            if (code.success) {
                draft.user_settings.user_list_style = convert_user_list_style(code.data);
            }
            return;
        }
        case "web_channel_default_view": {
            const code = z.number().safeParse(event.value);
            if (code.success) {
                draft.user_settings.web_channel_default_view = convert_web_channel_default_view(
                    code.data,
                );
            }
            return;
        }
    }
    const value = z.boolean().safeParse(event.value);
    if (!value.success) {
        return;
    }
    switch (event.property) {
        case "enter_sends":
            draft.user_settings.enter_sends = value.data;
            break;
        case "twenty_four_hour_time":
            draft.user_settings.twenty_four_hour_time = value.data;
            break;
        case "presence_enabled":
            draft.user_settings.presence_enabled = value.data;
            break;
        case "fluid_layout_width":
            draft.user_settings.fluid_layout_width = value.data;
            break;
        case "send_private_typing_notifications":
            draft.user_settings.send_private_typing_notifications = value.data;
            break;
        case "send_stream_typing_notifications":
            draft.user_settings.send_stream_typing_notifications = value.data;
            break;
        case "starred_message_counts":
            draft.user_settings.starred_message_counts = value.data;
            break;
        case "web_left_sidebar_show_channel_folders":
            draft.user_settings.web_left_sidebar_show_channel_folders = value.data;
            break;
        case "web_left_sidebar_unreads_count_summary":
            draft.user_settings.web_left_sidebar_unreads_count_summary = value.data;
            break;
        case "translate_emoticons":
            draft.user_settings.translate_emoticons = value.data;
            break;
        case "display_emoji_reaction_users":
            draft.user_settings.display_emoji_reaction_users = value.data;
            break;
        case "web_escape_navigates_to_home_view":
            draft.user_settings.web_escape_navigates_to_home_view = value.data;
            break;
        case "web_right_click_opens_message_actions_menu":
            draft.user_settings.web_right_click_opens_message_actions_menu = value.data;
            break;
        case "receives_typing_notifications":
            draft.user_settings.receives_typing_notifications = value.data;
            // The server stops sending typing events, so no "stop"
            // would come for the users shown as typing.
            if (!value.data) {
                draft.typing_user_ids = {};
            }
            break;
        case "enable_desktop_notifications":
        case "enable_sounds":
        case "enable_stream_desktop_notifications":
        case "enable_stream_audible_notifications":
        case "enable_stream_push_notifications":
        case "enable_stream_email_notifications":
        case "wildcard_mentions_notify":
        case "enable_followed_topic_desktop_notifications":
        case "enable_followed_topic_audible_notifications":
        case "enable_followed_topic_wildcard_mentions_notify":
        case "pm_content_in_desktop_notifications":
            draft.user_settings[event.property] = value.data;
            break;
        case "enable_drafts_synchronization":
            draft.user_settings.enable_drafts_synchronization = value.data;
            break;
        case "web_navigate_to_sent_message":
            draft.user_settings.web_navigate_to_sent_message = value.data;
            break;
    }
}

function apply_user_topic(
    draft: AppState,
    event: EventOf<"user_topic">,
    effects: EventEffects,
): void {
    const {stream_id, topic_name} = event;
    change_visibility(
        draft,
        stream_id,
        topic_name,
        () => {
            set_visibility_policy(
                draft,
                stream_id,
                topic_name,
                convert_visibility_policy(event.visibility_policy),
            );
        },
        effects,
    );
}

function apply_onboarding_steps(draft: AppState, event: EventOf<"onboarding_steps">): void {
    draft.one_time_notices = convert_one_time_notices(event.onboarding_steps);
}

function apply_muted_users(draft: AppState, event: EventOf<"muted_users">): void {
    const muted = new Set(event.muted_users.map(({id}) => id));
    for (const key of Object.keys(draft.muted_user_ids)) {
        const user_id = Number(key);
        if (!muted.has(user_id)) {
            Reflect.deleteProperty(draft.muted_user_ids, user_id);
        }
    }
    for (const user_id of muted) {
        draft.muted_user_ids[user_id] = true;
    }
}

function apply_presence(draft: AppState, event: EventOf<"presence">): void {
    if ("presences" in event) {
        update_presences(draft, event.presences);
        return;
    }
    let active_timestamp: number | undefined;
    let idle_timestamp: number | undefined;
    for (const {status, timestamp} of Object.values(event.presence)) {
        if (status === "active") {
            active_timestamp = Math.max(active_timestamp ?? 0, timestamp);
        }
        idle_timestamp = Math.max(idle_timestamp ?? 0, timestamp);
    }
    update_presences(
        draft,
        {[event.user_id]: {active_timestamp, idle_timestamp}},
        event.server_timestamp,
    );
}

function apply_scheduled_messages(draft: AppState, event: EventOf<"scheduled_messages">): void {
    switch (event.op) {
        case "add":
            for (const scheduled_message of event.scheduled_messages) {
                draft.scheduled_messages[scheduled_message.scheduled_message_id] =
                    convert_scheduled_message(scheduled_message);
            }
            return;
        case "update": {
            const id = event.scheduled_message.scheduled_message_id;
            const existing = draft.scheduled_messages[id];
            // As the web app, only a message the client knows of.
            if (existing === undefined) {
                return;
            }
            const updated = convert_scheduled_message(event.scheduled_message);
            // Changing the fields in place updates only what reads
            // them; a new recipient type needs a new object.
            if (existing.type === updated.type) {
                Object.assign(existing, updated);
            } else {
                draft.scheduled_messages[id] = updated;
            }
            return;
        }
        case "remove":
            Reflect.deleteProperty(draft.scheduled_messages, event.scheduled_message_id);
            return;
    }
}

function apply_reminders(draft: AppState, event: EventOf<"reminders">): void {
    switch (event.op) {
        case "add":
            for (const reminder of event.reminders) {
                draft.reminders[reminder.reminder_id] = convert_reminder(reminder);
            }
            return;
        case "remove":
            Reflect.deleteProperty(draft.reminders, event.reminder_id);
            return;
    }
}

function apply_event(draft: AppState, event: ServerEvent, effects: EventEffects): void {
    switch (event.type) {
        case "message":
            apply_message(draft, event, effects);
            return;
        case "update_message":
            apply_update_message(draft, event, effects);
            return;
        case "delete_message":
            apply_delete_message(draft, event, effects);
            return;
        case "reaction":
            apply_reaction(draft, event);
            return;
        case "submessage":
            apply_submessage(draft, event);
            return;
        case "update_message_flags":
            apply_update_message_flags(draft, event, effects);
            return;
        case "subscription":
            apply_subscription(draft, event, effects);
            return;
        case "stream":
            apply_stream(draft, event);
            return;
        case "channel_folder":
            apply_channel_folder(draft, event);
            return;
        case "realm_user":
            apply_realm_user(draft, event);
            return;
        case "realm":
            apply_realm(draft, event);
            return;
        case "realm_emoji":
            apply_realm_emoji(draft, event);
            return;
        case "realm_linkifiers":
            draft.realm_linkifiers = event.realm_linkifiers;
            return;
        case "default_streams":
            draft.realm.realm_default_streams = event.default_streams;
            return;
        case "saved_snippets":
            if (event.op === "remove") {
                Reflect.deleteProperty(draft.saved_snippets, event.saved_snippet_id);
            } else {
                draft.saved_snippets[event.saved_snippet.id] = event.saved_snippet;
            }
            return;
        case "navigation_view":
            apply_navigation_view(draft, event);
            return;
        case "user_group":
            apply_user_group(draft, event);
            return;
        case "user_settings":
            apply_user_settings(draft, event);
            return;
        case "user_topic":
            apply_user_topic(draft, event, effects);
            return;
        case "onboarding_steps":
            apply_onboarding_steps(draft, event);
            return;
        case "muted_users":
            apply_muted_users(draft, event);
            return;
        case "presence":
            apply_presence(draft, event);
            return;
        case "user_status":
            set_user_status(draft, event.user_id, event);
            return;
        case "custom_profile_fields":
            draft.custom_profile_fields = convert_custom_profile_fields(event.fields);
            return;
        case "typing":
        case "typing_edit_message":
            apply_typing(draft, event);
            return;
        case "url_embed_data":
            draft.url_embed_preview = {
                content: event.content,
                rendered_content: event.rendered_content,
            };
            return;
        case "scheduled_messages":
            apply_scheduled_messages(draft, event);
            return;
        case "restart":
            if (event.zulip_feature_level !== draft.realm.zulip_feature_level) {
                draft.realm.zulip_feature_level = event.zulip_feature_level;
                effects.feature_level_changed = true;
            }
            return;
        case "web_reload_client":
            effects.reload_requested = event.immediate ? "at_once" : "when_idle";
            return;
        case "reminders":
            apply_reminders(draft, event);
            return;
        // Drafts live outside the state, in the drafts store, which
        // the session's draft sync updates.
        case "drafts":
        case "heartbeat":
            return;
    }
}

// Applies one poll's events, in order, to a draft of the state.
export function new_event_effects(): EventEffects {
    return {
        stale_topic_channel_ids: new Set(),
        emptied_dm_conversations: new Set(),
        stale_narrow_keys: new Set(),
        narrow_match_checks: new Map(),
        received_message_ids: [],
        feature_level_changed: false,
        reload_requested: undefined,
    };
}

export function apply_events(draft: AppState, events: ServerEvent[]): EventEffects {
    const effects = new_event_effects();
    for (const event of events) {
        apply_event(draft, event, effects);
    }
    return effects;
}
