// Whether a message mentions the user by name, or only their group or
// everyone, as mention_classname in zulip/zulip's
// web/src/message_list_view.ts (Apache-2.0): its row has a color for
// each.

import {is_subscribed} from "../state/channel_info.ts";
import type {AppState, Message} from "../state/types.ts";

export type MentionKind = "direct" | "group";

// The server's flags don't tell a person's mention from their group's,
// so the content does.
function names_user(content: string, state: Pick<AppState, "current_user_id" | "users">): boolean {
    const template = document.createElement("template");
    template.innerHTML = content;
    return [...template.content.querySelectorAll<HTMLElement>(".user-mention:not(.silent)")].some(
        ({dataset}) =>
            dataset["userId"] === undefined
                ? // Mentions in old messages have only an email.
                  dataset["userEmail"] !== undefined &&
                  dataset["userEmail"] === state.users[state.current_user_id]?.email
                : dataset["userId"] === String(state.current_user_id),
    );
}

export function mention_kind(
    message: Message,
    state: Pick<AppState, "current_user_id" | "users" | "channels" | "archived_channels">,
): MentionKind | undefined {
    if (!message.is_mentioned) {
        return undefined;
    }
    if (!message.is_mentioned_directly || !names_user(message.content, state)) {
        return "group";
    }
    // As in Zulip, only in direct messages and subscribed channels.
    return message.type === "private" || is_subscribed(state, message.stream_id)
        ? "direct"
        : undefined;
}
