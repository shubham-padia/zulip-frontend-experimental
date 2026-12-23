// Checks a message before sending, as zulip/zulip's
// web/src/compose_validate.ts does, in the same priority order:
// recipient fields first, then the message content.

import {$t} from "../i18n.ts";
import {is_known_empty_dm} from "../state/dm_conversations.ts";
import type {PermissionState} from "../state/message_permissions.ts";
import {can_post_messages_in_channel} from "../state/message_permissions.ts";
import {can_mention_many_users} from "../state/permissions.ts";
import {can_use_empty_topic, is_topic_creation_blocked} from "../state/topics_policy.ts";
import type {AppState, Channel, ChannelInfo, Realm, User} from "../state/types.ts";
import {
    get_user_group_from_name,
    is_setting_group_empty,
    is_user_group_mention_disallowed,
    is_user_in_setting_group,
} from "../state/user_groups.ts";
import type {SuggestionState} from "../typeahead/person_suggestions.ts";
import {WILDCARD_MENTION_THRESHOLD, get_subscriber_count} from "../typeahead/person_suggestions.ts";

// The compose box's fields, named as compose_state's ComposeFocus.
export type ComposeField = "channel" | "topic" | "dm" | "content";

// An error that Zulip shows as a banner above the compose box,
// rather than next to a field.
export type ComposeErrorBanner =
    | {kind: "not_subscribed"; channel_id: number}
    | {kind: "channel_does_not_exist"; channel_id: number}
    | {kind: "topic_missing"}
    | {kind: "wildcard_not_allowed"; wildcard: string}
    // The user may notify everyone in a large channel, once they
    // confirm it.
    | {kind: "wildcard_warning"; wildcard: string; channel_id: number; subscriber_count: number};

// Those about notifying everyone in a channel.
export type WildcardBanner = Extract<
    ComposeErrorBanner,
    {kind: "wildcard_not_allowed" | "wildcard_warning"}
>;

export type ComposeError = {
    field: ComposeField;
    message: string;
    banner?: ComposeErrorBanner;
};

export type MentionState = SuggestionState & Pick<AppState, "current_user_id" | "user_groups">;

// As the Zulip web app sends it: without trailing whitespace or
// leading blank lines, but keeping leading spaces, which can be
// Markdown indentation.
export function content_to_send(content: string): string {
    return content.trimEnd().replace(/^(\r?\n)+/, "");
}

export function topic_to_send(topic: string): string {
    return topic.trim();
}

// The server counts lengths in Unicode code points, not UTF-16
// code units.
function code_point_length(text: string): number {
    return [...text].length;
}

// As Zulip's util.is_topic_name_considered_empty: where the empty
// topic is not allowed, neither are "(no topic)" and the name the
// empty topic is shown with, such as "general chat".
export function is_topic_considered_empty(topic: string, realm: Realm): boolean {
    const trimmed = topic_to_send(topic);
    return (
        trimmed === "" ||
        trimmed === "(no topic)" ||
        trimmed === realm.realm_empty_topic_display_name
    );
}

type DmPermissionState = Pick<
    AppState,
    "realm" | "users" | "user_groups" | "current_user_id" | "recent_dm_conversations" | "narrows"
>;

// Why the user may not send a direct message to user_ids, if they may
// not, as check_dm_permissions_and_get_error_string. Unless the user
// is in the organization's direct_message_permission_group, the
// conversation needs a person other than the user who is, while
// conversations of only bots and the user are always allowed. Only
// members of direct_message_initiator_group may start a conversation;
// where the client does not know that it is new, the server decides.
export function dm_permission_error(
    user_ids: readonly number[],
    state: DmPermissionState,
): string | undefined {
    const error = dm_authorization_error(user_ids, state);
    if (error !== undefined) {
        return error;
    }
    if (is_known_empty_dm(user_ids, state) && !can_start_dm(user_ids, state)) {
        return $t({defaultMessage: "You are not allowed to start direct message conversations."});
    }
    return undefined;
}

// As people.user_can_initiate_direct_message_thread.
function can_start_dm(user_ids: readonly number[], state: DmPermissionState): boolean {
    return (
        is_user_in_setting_group(
            state.realm.realm_direct_message_initiator_group,
            state.current_user_id,
            state,
        ) ||
        user_ids.every(
            (user_id) => user_id === state.current_user_id || state.users[user_id]?.is_bot === true,
        )
    );
}

function dm_authorization_error(
    user_ids: readonly number[],
    state: DmPermissionState,
): string | undefined {
    const setting = state.realm.realm_direct_message_permission_group;
    if (is_user_in_setting_group(setting, state.current_user_id, state)) {
        return undefined;
    }
    const humans = user_ids.filter(
        (user_id) => user_id !== state.current_user_id && state.users[user_id]?.is_bot !== true,
    );
    if (
        humans.length === 0 ||
        humans.some((user_id) => is_user_in_setting_group(setting, user_id, state))
    ) {
        return undefined;
    }
    if (is_setting_group_empty(setting, state)) {
        return $t({defaultMessage: "Direct messages are disabled in this organization."});
    }
    return $t({
        defaultMessage: "This conversation does not include any users who can authorize it.",
    });
}

// Why a direct message cannot reach some of its recipients, if any is
// not an active user. As people.is_person_active, users whose data
// the user may not see count as active.
function inactive_recipient_error(
    user_ids: readonly number[],
    users: AppState["users"],
): string | undefined {
    if (user_ids.every((user_id) => users[user_id]?.is_active !== false)) {
        return undefined;
    }
    return user_ids.some((user_id) => users[user_id]?.is_deleted === true)
        ? $t({defaultMessage: "You cannot send messages to deleted users."})
        : $t({defaultMessage: "You cannot send messages to deactivated users."});
}

// Why the recipients of a direct message are invalid, as the web
// app's validate_private_message(false), which shows this as soon as
// the recipients change and disables the message field. No
// recipients is an error only on sending, from validate_compose.
export function dm_recipient_error(
    user_ids: readonly number[],
    state: DmPermissionState,
): string | undefined {
    if (user_ids.length === 0) {
        return undefined;
    }
    const permission_error = dm_permission_error(user_ids, state);
    if (permission_error !== undefined) {
        return permission_error;
    }
    return inactive_recipient_error(user_ids, state.users);
}

// As the web app's util.find_stream_wildcard_mentions: the first
// @**all**, @**everyone**, @**stream** or @**channel** mention.
export function find_stream_wildcard_mention(content: string): string | undefined {
    return /(?:^|[\s"'(/<[{])(@\*{2}(all|everyone|stream|channel)\*{2})/.exec(content)?.[2];
}

// As the web app's markdown.get_user_group_mentions: the names of
// the groups that the content mentions, not silently. This may match
// text the server does not treat as a mention, such as code.
export function get_user_group_mentions(content: string): string[] {
    return Array.from(content.matchAll(/(?:^|[\s"'(/<[{])(?=@\*([^*]+)\*)/g), (match) => match[1]!);
}

// As the web app's get_message_too_long_for_compose_error.
export function message_too_long_text(max_length: number): string {
    return $t(
        {defaultMessage: "Message length shouldn't be greater than {max_length} characters."},
        {max_length},
    );
}

// The checks of the mentions in a message, with the server's check of
// group mentions, which the web app leaves to the server.
function validate_mentions(
    content: string,
    channel: Channel | undefined,
    state: MentionState,
    wildcard_acknowledged: boolean,
): ComposeError | undefined {
    const disallowed_name = get_user_group_mentions(content).find((name) =>
        is_user_group_mention_disallowed(name, state),
    );
    const disallowed_group =
        disallowed_name === undefined
            ? undefined
            : get_user_group_from_name(disallowed_name, state);
    if (disallowed_group !== undefined) {
        return {
            field: "content",
            message: $t(
                {
                    defaultMessage:
                        "You are not allowed to mention user group ''{user_group_name}''.",
                },
                {user_group_name: disallowed_group.name},
            ),
        };
    }
    return channel === undefined
        ? undefined
        : validate_wildcard_mention(content, channel.stream_id, state, wildcard_acknowledged);
}

// As the web app's validate_stream_message_mentions, for a message
// that is sent and one that is edited: whether it may notify everyone
// in a large channel, which the user then has to confirm.
export function validate_wildcard_mention(
    content: string,
    channel_id: number,
    state: MentionState,
    wildcard_acknowledged: boolean,
): (ComposeError & {banner: WildcardBanner}) | undefined {
    const wildcard_mention = find_stream_wildcard_mention(content);
    const subscriber_count = get_subscriber_count(state, channel_id);
    if (wildcard_mention === undefined || subscriber_count <= WILDCARD_MENTION_THRESHOLD) {
        return undefined;
    }
    if (!can_mention_many_users(state)) {
        return {
            field: "content",
            message: $t(
                {
                    defaultMessage:
                        "You do not have permission to use @{wildcard_mention_string} mentions in this channel.",
                },
                {wildcard_mention_string: wildcard_mention},
            ),
            banner: {kind: "wildcard_not_allowed", wildcard: wildcard_mention},
        };
    }
    if (wildcard_acknowledged) {
        return undefined;
    }
    return {
        field: "content",
        message: $t({defaultMessage: "Please acknowledge the warning to send the message."}),
        banner: {
            kind: "wildcard_warning",
            wildcard: wildcard_mention,
            channel_id,
            subscriber_count,
        },
    };
}

export function validate_compose(options: {
    kind: "channel" | "dm";
    // The channel id a channel message goes to, if one is picked.
    channel_id: number | undefined;
    // The channel, if the user is subscribed to it.
    channel: Channel | undefined;
    // The channel, if the user can see it without being subscribed.
    unsubscribed_channel?: ChannelInfo | undefined;
    topic: string;
    // The recipients of a direct message.
    user_ids: readonly number[];
    users: Record<number, User>;
    // From dm_permission_error, for a direct message.
    dm_permission_error?: string | undefined;
    content: string;
    state: PermissionState & Pick<AppState, "fetched_topics">;
    // Whether files are still uploading into the message.
    upload_in_progress?: boolean;
    // For the checks of the message's mentions.
    mention_state?: MentionState;
    // Whether the user confirmed a wildcard mention in a large
    // channel.
    wildcard_acknowledged?: boolean;
}): ComposeError | undefined {
    const {state} = options;
    const {realm} = state;
    if (options.kind === "channel") {
        if (options.channel_id === undefined) {
            return {field: "channel", message: $t({defaultMessage: "Please select a channel."})};
        }
        const channel = options.channel ?? options.unsubscribed_channel;
        if (
            !can_use_empty_topic(state, channel) &&
            is_topic_considered_empty(options.topic, realm)
        ) {
            return {
                field: "topic",
                message: $t(
                    {
                        defaultMessage:
                            "Sending messages to the {empty_topic_display_name} topic is not allowed in this channel.",
                    },
                    {empty_topic_display_name: realm.realm_empty_topic_display_name},
                ),
                banner: {kind: "topic_missing"},
            };
        }
        // The user may have unsubscribed, or the channel been
        // archived, while composing.
        if (options.channel === undefined) {
            if (options.unsubscribed_channel !== undefined) {
                return {
                    field: "channel",
                    message: $t({
                        defaultMessage:
                            "You're not subscribed to this channel. You will not be notified if other users reply to your message.",
                    }),
                    banner: {kind: "not_subscribed", channel_id: options.channel_id},
                };
            }
            return {
                field: "channel",
                message: $t({defaultMessage: "Please select a valid channel."}),
                banner: {kind: "channel_does_not_exist", channel_id: options.channel_id},
            };
        }
        if (!can_post_messages_in_channel(state, options.channel)) {
            return {
                field: "channel",
                message: $t({
                    defaultMessage: "You do not have permission to post in this channel.",
                }),
            };
        }
        if (is_topic_creation_blocked(state, options.channel, options.topic)) {
            return {
                field: "topic",
                message: $t({
                    defaultMessage:
                        "You are not allowed to start new topics in this channel. Choose an existing topic from the typeahead.",
                }),
            };
        }
        if (code_point_length(topic_to_send(options.topic)) > realm.max_topic_length) {
            return {
                field: "topic",
                message: $t(
                    {
                        defaultMessage:
                            "Topic length shouldn't be greater than {max_length} characters.",
                    },
                    {max_length: realm.max_topic_length},
                ),
            };
        }
    } else {
        if (options.user_ids.length === 0) {
            return {field: "dm", message: $t({defaultMessage: "Please add a valid recipient."})};
        }
        if (options.dm_permission_error !== undefined) {
            return {field: "dm", message: options.dm_permission_error};
        }
        const inactive_error = inactive_recipient_error(options.user_ids, options.users);
        if (inactive_error !== undefined) {
            return {field: "dm", message: inactive_error};
        }
    }

    const content = content_to_send(options.content);
    if (/^\s*$/.test(content)) {
        return {field: "content", message: $t({defaultMessage: "Compose a message."})};
    }
    if (code_point_length(content) > realm.max_message_length) {
        return {
            field: "content",
            message: message_too_long_text(realm.max_message_length),
        };
    }
    if (options.upload_in_progress === true) {
        return {
            field: "content",
            message: $t({defaultMessage: "Cannot send message while files are being uploaded."}),
        };
    }
    if (options.mention_state !== undefined) {
        return validate_mentions(
            content,
            options.kind === "channel" ? options.channel : undefined,
            options.mention_state,
            options.wildcard_acknowledged === true,
        );
    }
    return undefined;
}
