// The warnings the compose box shows about where a message goes, as
// zulip/zulip's web/src/compose_validate.ts (Apache-2.0) shows them
// as banners: a channel the user is not subscribed to, mentioned
// users and groups who will not see the message, a link to a
// private channel, guests among the recipients of a direct message
// and a resolved topic. Zulip adds most of these as the user picks
// a mention or link in the typeahead; here they follow the message's
// text, so that typed and pasted mentions count too.

import {has_content_access} from "../channels/channel_permissions.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";
import {get_recursive_group_members, is_user_in_setting_group} from "../state/user_groups.ts";
import {ROLE_ADMINISTRATOR} from "../user_roles.ts";

import type {ComposeRecipient} from "./compose_recipient.ts";

export type WarningState = Pick<
    AppState,
    | "realm"
    | "current_user_id"
    | "users"
    | "user_groups"
    | "channels"
    | "unsubscribed_channels"
    | "channel_subscribers"
>;

export type ComposeWarning =
    // The user is not subscribed to the channel, and cannot send to
    // it until they are.
    | {kind: "not_subscribed"; channel_id: number; can_subscribe: boolean}
    // The channel was archived, or the user lost access to it.
    | {kind: "channel_does_not_exist"; channel_id: number}
    | {
          kind: "recipient_not_subscribed";
          channel_id: number;
          user_id: number;
          can_subscribe_others: boolean;
      }
    | {kind: "group_not_subscribed"; channel_id: number; group_id: number}
    | {kind: "private_channel_link"; channel_id: number; linked_channel_id: number}
    | {kind: "guest_in_dm"; user_ids: number[]}
    | {kind: "topic_resolved"; channel_id: number; topic: string};

// As Zulip's resolved_topic.RESOLVED_TOPIC_PREFIX.
export const resolved_topic_prefix = "✔ ";

const wildcard_names = new Set(["all", "everyone", "stream", "channel", "topic"]);

// A mention or link starts the text or follows a space or an
// opening mark, as in the server's markdown/mention.py. A silent
// mention, @_**Name**, notifies no one and so is left out.
const mention_start = String.raw`(?<![^\s"'(/<[{])`;
const user_mention_pattern = new RegExp(`${mention_start}@\\*\\*([^*]+)\\*\\*`, "g");
const group_mention_pattern = new RegExp(`${mention_start}@\\*([^*]+)\\*`, "g");
const channel_link_pattern = new RegExp(`${mention_start}#\\*\\*([^*>]+)(?:>[^*]*)?\\*\\*`, "g");

function match_texts(pattern: RegExp, content: string): string[] {
    return content
        .matchAll(pattern)
        .map((match) => match[1] ?? "")
        .toArray();
}

// The users a message mentions, by @**Name**, @**Name|id** or
// @**|id**, in order and once each. A name that several active users
// share mentions none of them, as on the server.
export function find_user_mentions(content: string, state: Pick<AppState, "users">): number[] {
    const user_ids = new Set<number>();
    for (const text of match_texts(user_mention_pattern, content)) {
        const separator = text.lastIndexOf("|");
        if (separator !== -1) {
            const user_id = Number(text.slice(separator + 1));
            if (Number.isSafeInteger(user_id) && state.users[user_id] !== undefined) {
                user_ids.add(user_id);
            }
            continue;
        }
        if (wildcard_names.has(text)) {
            continue;
        }
        const name = text.toLowerCase();
        const matches = Object.values(state.users).filter(
            (user) => user.is_active && user.full_name.toLowerCase() === name,
        );
        if (matches.length === 1) {
            user_ids.add(matches[0]!.user_id);
        }
    }
    return [...user_ids];
}

// The active user groups a message mentions by @*name*.
export function find_group_mentions(
    content: string,
    state: Pick<AppState, "user_groups">,
): number[] {
    const group_ids = new Set<number>();
    for (const text of match_texts(group_mention_pattern, content)) {
        const name = text.toLowerCase();
        const group = Object.values(state.user_groups).find(
            (candidate) => !candidate.deactivated && candidate.name.toLowerCase() === name,
        );
        if (group !== undefined) {
            group_ids.add(group.id);
        }
    }
    return [...group_ids];
}

function find_channel_by_name(state: WarningState, name: string): ChannelInfo | undefined {
    const key = name.toLowerCase();
    return [...Object.values(state.channels), ...Object.values(state.unsubscribed_channels)].find(
        (channel) => channel.name.toLowerCase() === key,
    );
}

// The channels a message links to by #**name** or #**name>topic**.
export function find_channel_links(content: string, state: WarningState): number[] {
    const channel_ids = new Set<number>();
    for (const text of match_texts(channel_link_pattern, content)) {
        const channel = find_channel_by_name(state, text);
        if (channel !== undefined) {
            channel_ids.add(channel.stream_id);
        }
    }
    return [...channel_ids];
}

// Whether a user is subscribed to a channel, or undefined while the
// client does not know.
export function is_user_subscribed(
    state: WarningState,
    channel_id: number,
    user_id: number,
): boolean | undefined {
    if (user_id === state.current_user_id) {
        return state.channels[channel_id] !== undefined;
    }
    const subscribers = state.channel_subscribers[channel_id];
    if (subscribers?.status !== "loaded") {
        return undefined;
    }
    return subscribers.subscribed[user_id] === true;
}

// As Zulip's peer_data.is_subscriber_subset: whether every
// subscriber of the first channel is subscribed to the second, or
// undefined while the client does not know. A failed fetch counts
// as not, so that the user is warned.
function is_subscriber_subset(
    state: WarningState,
    channel_id: number,
    other_channel_id: number,
): boolean | undefined {
    const subscribers = state.channel_subscribers[channel_id];
    const other_subscribers = state.channel_subscribers[other_channel_id];
    if (subscribers?.status === "failed" || other_subscribers?.status === "failed") {
        return false;
    }
    if (subscribers?.status !== "loaded" || other_subscribers?.status !== "loaded") {
        return undefined;
    }
    return Object.keys(subscribers.subscribed).every(
        (user_id) => other_subscribers.subscribed[Number(user_id)] === true,
    );
}

function is_guest(state: WarningState): boolean {
    return state.users[state.current_user_id]?.is_guest === true;
}

// As Zulip's stream_data.can_subscribe_others. Organization
// administrators may administer every channel.
export function can_subscribe_others(state: WarningState, channel: ChannelInfo): boolean {
    if (!has_content_access(state, channel) || is_guest(state)) {
        return false;
    }
    const user_id = state.current_user_id;
    const role = state.users[user_id]?.role;
    return (
        (role !== undefined && role <= ROLE_ADMINISTRATOR) ||
        is_user_in_setting_group(state.realm.realm_can_add_subscribers_group, user_id, state) ||
        is_user_in_setting_group(channel.can_administer_channel_group, user_id, state) ||
        is_user_in_setting_group(channel.can_add_subscribers_group, user_id, state)
    );
}

// As Zulip's settings_data.user_has_permission_for_group_setting for
// can_mention_many_users_group, which lets guests in.
export function can_mention_many_users(state: WarningState): boolean {
    return is_user_in_setting_group(
        state.realm.realm_can_mention_many_users_group,
        state.current_user_id,
        state,
    );
}

// A key that is the same for the same warning, to remember that the
// user dismissed it.
export function warning_key(warning: ComposeWarning): string {
    switch (warning.kind) {
        case "not_subscribed":
        case "channel_does_not_exist":
            return `${warning.kind}:${warning.channel_id}`;
        case "recipient_not_subscribed":
            return `${warning.kind}:${warning.channel_id}:${warning.user_id}`;
        case "group_not_subscribed":
            return `${warning.kind}:${warning.channel_id}:${warning.group_id}`;
        case "private_channel_link":
            return `${warning.kind}:${warning.channel_id}:${warning.linked_channel_id}`;
        case "guest_in_dm":
            return `${warning.kind}:${warning.user_ids.join(",")}`;
        // "topic_resolved"
        default:
            return `${warning.kind}:${warning.channel_id}:${warning.topic}`;
    }
}

function channel_warnings(
    channel_id: number,
    topic: string,
    content: string,
    state: WarningState,
): ComposeWarning[] {
    const unsubscribed = state.unsubscribed_channels[channel_id];
    if (unsubscribed !== undefined) {
        return [
            {
                kind: "not_subscribed",
                channel_id,
                can_subscribe: has_content_access(state, unsubscribed),
            },
        ];
    }
    const channel = state.channels[channel_id];
    if (channel === undefined) {
        return [{kind: "channel_does_not_exist", channel_id}];
    }
    const warnings: ComposeWarning[] = [];
    if (content !== "" && topic.startsWith(resolved_topic_prefix)) {
        warnings.push({kind: "topic_resolved", channel_id, topic});
    }
    for (const user_id of find_user_mentions(content, state)) {
        const user = state.users[user_id];
        if (
            user === undefined ||
            user.is_bot ||
            !user.is_active ||
            user_id === state.current_user_id
        ) {
            continue;
        }
        if (is_user_subscribed(state, channel_id, user_id) === false) {
            warnings.push({
                kind: "recipient_not_subscribed",
                channel_id,
                user_id,
                can_subscribe_others: can_subscribe_others(state, channel),
            });
        }
    }
    const groups = find_group_mentions(content, state).flatMap(
        (group_id) => state.user_groups[group_id] ?? [],
    );
    for (const group of groups) {
        const statuses = new Set(
            [...get_recursive_group_members(group, state)]
                .filter((user_id) => state.users[user_id]?.is_active === true)
                .map((user_id) => is_user_subscribed(state, channel_id, user_id)),
        );
        if (statuses.has(true) || statuses.has(undefined)) {
            continue;
        }
        warnings.push({kind: "group_not_subscribed", channel_id, group_id: group.id});
    }
    for (const linked_channel_id of find_channel_links(content, state)) {
        const linked =
            state.channels[linked_channel_id] ?? state.unsubscribed_channels[linked_channel_id];
        if (
            linked === undefined ||
            !linked.invite_only ||
            linked_channel_id === channel_id ||
            is_subscriber_subset(state, channel_id, linked_channel_id) !== false
        ) {
            continue;
        }
        warnings.push({kind: "private_channel_link", channel_id, linked_channel_id});
    }
    return warnings;
}

// The warnings for a message being composed, in the order the
// compose box shows them.
export function compose_warnings(
    recipient: ComposeRecipient,
    content: string,
    state: WarningState,
): ComposeWarning[] {
    if (recipient.kind === "dm") {
        if (!state.realm.realm_enable_guest_user_dm_warning) {
            return [];
        }
        const guest_ids = recipient.user_ids.filter(
            (user_id) =>
                user_id !== state.current_user_id && state.users[user_id]?.is_guest === true,
        );
        return guest_ids.length === 0 ? [] : [{kind: "guest_in_dm", user_ids: guest_ids}];
    }
    if (recipient.channel_id === undefined) {
        return [];
    }
    return channel_warnings(recipient.channel_id, recipient.topic, content, state);
}

// The channels whose subscribers the warnings need, to fetch them.
export function channels_needing_subscribers(
    recipient: ComposeRecipient,
    content: string,
    state: WarningState,
): number[] {
    if (recipient.kind !== "channel" || recipient.channel_id === undefined) {
        return [];
    }
    if (state.channels[recipient.channel_id] === undefined) {
        return [];
    }
    const needs_target =
        find_user_mentions(content, state).some((user_id) => user_id !== state.current_user_id) ||
        find_group_mentions(content, state).length > 0;
    const private_links = find_channel_links(content, state).filter(
        (channel_id) =>
            channel_id !== recipient.channel_id &&
            (state.channels[channel_id] ?? state.unsubscribed_channels[channel_id])?.invite_only ===
                true,
    );
    const channel_ids =
        needs_target || private_links.length > 0 ? [recipient.channel_id, ...private_links] : [];
    return channel_ids.filter((channel_id) => state.channel_subscribers[channel_id] === undefined);
}
