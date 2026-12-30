// Where a message can be forwarded to with one tap: the conversations
// with the newest messages, and once the user types, every topic and
// person that matches.

import {dm_recipient_error} from "../compose/compose_validate.ts";
import {get_dm_recipient_suggestions} from "../compose/dm_recipients.ts";
import {intl} from "../i18n.ts";
import {
    get_recipient_names,
    pm_lookup_key_from_user_ids,
    sorted_other_user_ids,
} from "../people.ts";
import type {RecentConversation} from "../recent_view/recent_view_data.ts";
import {conversation_passes_filters} from "../recent_view/recent_view_data.ts";
import {get_channel_info, subscribed_channels} from "../state/channel_info.ts";
import type {DeletableMessage} from "../state/message_permissions.ts";
import {can_delete_message, can_post_messages_in_channel} from "../state/message_permissions.ts";
import {can_use_empty_topic, is_empty_topic_only_channel} from "../state/topics_policy.ts";
import type {AppState, Message, MessageRecipient} from "../state/types.ts";
import {get_final_topic_display_name, topic_key} from "../topics.ts";
import type {Recency} from "../typeahead/people_ranking.ts";
import {get_recent_topic_names} from "../typeahead/people_ranking.ts";
import {query_matches_string_in_any_order} from "../typeahead/typeahead.ts";

// More are a search away.
const MAX_PLACES = 50;
// Each channel's topics are a request, so only once what the user typed
// says well enough which channel they mean.
const MAX_CHANNELS_TO_LOAD = 3;

// As the keys of RecentConversation.
function dm_key(user_ids: readonly number[], current_user_id: number): string {
    return `dm:${pm_lookup_key_from_user_ids(user_ids, current_user_id)}`;
}

export function forward_place_key(place: MessageRecipient, current_user_id: number): string {
    return place.kind === "channel"
        ? topic_key(place.channel_id, place.topic)
        : dm_key(place.user_ids, current_user_id);
}

export function forward_place_name(place: MessageRecipient, state: AppState): string {
    return place.kind === "channel"
        ? get_final_topic_display_name(place.topic, state.realm)
        : intl.formatList(get_recipient_names(place.user_ids, state), {
              style: "long",
              type: "unit",
          });
}

// The places found now, after those that are shown already, which stay
// where they are.
export function add_new_places(
    shown: readonly MessageRecipient[],
    found: readonly MessageRecipient[],
    current_user_id: number,
): MessageRecipient[] {
    const shown_keys = new Set(shown.map((place) => forward_place_key(place, current_user_id)));
    return [
        ...shown,
        ...found.filter((place) => !shown_keys.has(forward_place_key(place, current_user_id))),
    ];
}

function may_send_to(place: MessageRecipient, state: AppState): boolean {
    if (place.kind === "dm") {
        return dm_recipient_error(place.user_ids, state) === undefined;
    }
    const channel = get_channel_info(state, place.channel_id);
    return (
        channel !== undefined &&
        state.archived_channels[place.channel_id] === undefined &&
        can_post_messages_in_channel(state, channel) &&
        (place.topic === ""
            ? can_use_empty_topic(state, channel)
            : !is_empty_topic_only_channel(channel, state.realm))
    );
}

// Whether the user could delete a message that they send there now.
export function can_undo_sending_to(place: MessageRecipient, state: AppState): boolean {
    const message: DeletableMessage = {
        sender_id: state.current_user_id,
        timestamp: Date.now() / 1000,
        is_local_echo: false,
        ...(place.kind === "channel"
            ? {type: "stream", stream_id: place.channel_id}
            : {type: "private"}),
    };
    return can_delete_message(state, message);
}

function place_of(conversation: RecentConversation): MessageRecipient {
    return conversation.kind === "topic"
        ? {kind: "channel", channel_id: conversation.channel_id, topic: conversation.topic}
        : {kind: "dm", user_ids: conversation.user_ids};
}

export function get_forward_places(options: {
    state: AppState;
    // Newest first.
    conversations: readonly RecentConversation[];
    get_recency: () => Recency;
    // What the user typed.
    query: string;
    // The message, to leave out its own conversation.
    from: Message;
    // Asks for the topics of a channel that the user may look for.
    load_channel_topics: (channel_id: number) => void;
}): MessageRecipient[] {
    const {state, conversations, get_recency, from} = options;
    const query = options.query.trim();
    const from_key =
        from.type === "stream"
            ? topic_key(from.stream_id, from.topic)
            : dm_key(from.recipient_ids, state.current_user_id);
    const places = new Map<string, MessageRecipient>();
    const add = (place: MessageRecipient): void => {
        const key = forward_place_key(place, state.current_user_id);
        if (
            key !== from_key &&
            places.size < MAX_PLACES &&
            !places.has(key) &&
            may_send_to(place, state)
        ) {
            places.set(key, place);
        }
    };

    for (const conversation of conversations) {
        if (
            conversation_passes_filters(
                conversation,
                {
                    include_dms: true,
                    unread: false,
                    participated: false,
                    // Who looks for a muted topic finds it.
                    topics: query === "" ? "unmuted_topics" : "all_topics",
                    folder: "any",
                    search: query,
                },
                state,
            )
        ) {
            add(place_of(conversation));
        }
    }
    if (query === "") {
        return places.values().toArray();
    }

    const people = get_dm_recipient_suggestions(query, state, {
        user_ids: [],
        recency: get_recency(),
        stream_id: undefined,
        topic: undefined,
    });
    for (const suggestion of people) {
        if (suggestion.type === "user") {
            const {user_id} = suggestion.user;
            const others = sorted_other_user_ids([user_id], state.current_user_id);
            add({kind: "dm", user_ids: others});
        }
    }
    const channels = subscribed_channels(state);
    const named = channels.filter((channel) =>
        query_matches_string_in_any_order(query, channel.name, " "),
    );
    if (named.length <= MAX_CHANNELS_TO_LOAD) {
        for (const channel of named) {
            options.load_channel_topics(channel.stream_id);
        }
    }
    for (const channel of channels) {
        for (const topic of get_recent_topic_names(state, get_recency, channel.stream_id)) {
            const names = `${channel.name} ${get_final_topic_display_name(topic, state.realm)}`;
            if (query_matches_string_in_any_order(query, names, " ")) {
                add({kind: "channel", channel_id: channel.stream_id, topic});
            }
        }
    }
    return places.values().toArray();
}
