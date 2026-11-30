// Checks a message before sending, as zulip/zulip's
// web/src/compose_validate.ts does, in the same priority order:
// recipient fields first, then the message content.

import {$t} from "../i18n.ts";
import type {Realm} from "../state/types.ts";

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

function is_topic_considered_empty(topic: string): boolean {
    const trimmed = topic_to_send(topic);
    return trimmed === "" || trimmed === "(no topic)";
}

export function validate_compose(options: {
    kind: "channel" | "dm";
    topic: string;
    content: string;
    realm: Realm;
}): ComposeError | undefined {
    const {realm} = options;
    if (options.kind === "channel") {
        if (
            realm.realm_topics_policy === "disable_empty_topic" &&
            is_topic_considered_empty(options.topic)
        ) {
            return {
                field: "topic",
                message: $t({defaultMessage: "Topics are required in this organization."}),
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
