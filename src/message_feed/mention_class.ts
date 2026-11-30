// How a message row is highlighted for mentioning the current user,
// as Zulip's get_calculated_message_container_variables in
// message_list_view.ts.

import type {Message} from "../state/types.ts";

export type MentionClass = "direct" | "group";

// Whether the content mentions the user by name; a silent mention
// does not count.
function mentions_user_directly(content: string, user_id: number): boolean {
    const template = document.createElement("template");
    template.innerHTML = content;
    return [...template.content.querySelectorAll<HTMLElement>(".user-mention:not(.silent)")].some(
        (mention) => mention.dataset["userId"] === String(user_id),
    );
}

export function mention_class(
    message: Message,
    current_user_id: number,
    // Whether the current user is subscribed to the message's
    // channel.
    is_subscribed: (channel_id: number) => boolean,
): MentionClass | undefined {
    const mentioned =
        message.is_mentioned ||
        message.is_stream_wildcard_mentioned ||
        message.is_topic_wildcard_mentioned;
    if (!mentioned) {
        return undefined;
    }
    // The API does not tell a user mention from a group mention, so
    // as Zulip, look for a mention of the user in the content. A
    // message that mentions the user only through a group or a
    // wildcard is a group mention.
    if (message.is_mentioned && mentions_user_directly(message.content, current_user_id)) {
        // Direct mentions are highlighted only in direct messages and
        // subscribed channels.
        return message.type === "private" || is_subscribed(message.stream_id)
            ? "direct"
            : undefined;
    }
    return "group";
}
