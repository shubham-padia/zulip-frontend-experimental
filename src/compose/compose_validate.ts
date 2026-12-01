// Checks a message before sending, as zulip/zulip's
// web/src/compose_validate.ts does, in the same priority order:
// recipient fields first, then the message content.

import {$t} from "../i18n.ts";
import type {Channel, Realm, User} from "../state/types.ts";

// The compose box's fields, named as compose_state's ComposeFocus.
export type ComposeField = "channel" | "topic" | "dm" | "content";

export type ComposeError = {field: ComposeField; message: string};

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

function channel_topics_policy(
    channel: Channel,
    realm: Realm,
): Exclude<Channel["topics_policy"], "inherit"> {
    return channel.topics_policy === "inherit" ? realm.realm_topics_policy : channel.topics_policy;
}

// As Zulip's stream_data.can_use_empty_topic. Zulip also checks the
// channel's can_create_topic_group permission, which the app state
// does not carry; everyone may create topics by default.
export function can_use_empty_topic(channel: Channel | undefined, realm: Realm): boolean {
    if (channel === undefined) {
        return false;
    }
    return channel_topics_policy(channel, realm) !== "disable_empty_topic";
}

// As Zulip's stream_data.is_empty_topic_only_channel: messages in
// the channel can only go to the empty topic.
export function is_empty_topic_only_channel(channel: Channel | undefined, realm: Realm): boolean {
    if (channel === undefined) {
        return false;
    }
    return channel_topics_policy(channel, realm) === "empty_topic_only";
}

export function validate_compose(options: {
    kind: "channel" | "dm";
    // The channel id a channel message goes to, if one is picked.
    channel_id: number | undefined;
    // The channel, if it is in the state.
    channel: Channel | undefined;
    topic: string;
    // The recipients of a direct message.
    user_ids: readonly number[];
    users: Record<number, User>;
    content: string;
    realm: Realm;
    // Whether files are still uploading into the message.
    upload_in_progress?: boolean;
}): ComposeError | undefined {
    const {realm} = options;
    if (options.kind === "channel") {
        if (options.channel_id === undefined) {
            return {field: "channel", message: $t({defaultMessage: "Please select a channel."})};
        }
        // The user may have unsubscribed, or the channel been
        // deleted, while composing.
        if (options.channel === undefined) {
            return {
                field: "channel",
                message: $t({defaultMessage: "Please select a valid channel."}),
            };
        }
        if (
            !can_use_empty_topic(options.channel, realm) &&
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
        if (options.user_ids.some((user_id) => options.users[user_id]?.is_active !== true)) {
            return {
                field: "dm",
                message: $t({defaultMessage: "You cannot send messages to deactivated users."}),
            };
        }
    }

    const content = content_to_send(options.content);
    if (/^\s*$/.test(content)) {
        return {field: "content", message: $t({defaultMessage: "Compose a message."})};
    }
    if (code_point_length(content) > realm.max_message_length) {
        return {
            field: "content",
            message: $t(
                {
                    defaultMessage:
                        "Message length shouldn't be greater than {max_length} characters.",
                },
                {max_length: realm.max_message_length},
            ),
        };
    }
    if (options.upload_in_progress === true) {
        return {
            field: "content",
            message: $t({defaultMessage: "Cannot send message while files are being uploaded."}),
        };
    }
    return undefined;
}

// As Zulip's compose_validate.check_overflow_text: how close the
// message is to the organization's length limit. The indicator shows
// the characters left within 900 of the limit, and how far over it
// the message goes. Trailing spaces do not count, as they do not
// send.
export function message_length_status(
    content: string,
    max_message_length: number,
): {kind: "within" | "approaching" | "over"; remaining: number} {
    const remaining = max_message_length - code_point_length(content.trimEnd());
    if (remaining < 0) {
        return {kind: "over", remaining};
    }
    return {kind: remaining <= 900 ? "approaching" : "within", remaining};
}
