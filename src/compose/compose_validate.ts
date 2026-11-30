// Checks a message before sending, as zulip/zulip's
// web/src/compose_validate.ts does, in the same priority order:
// recipient fields first, then the message content.

import {$t} from "../i18n.ts";
import type {Channel, Realm} from "../state/types.ts";

export type ComposeField = "topic" | "content";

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
    // The channel a channel message goes to, if it is in the state.
    channel: Channel | undefined;
    topic: string;
    content: string;
    realm: Realm;
}): ComposeError | undefined {
    const {realm} = options;
    if (options.kind === "channel") {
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
    return undefined;
}
