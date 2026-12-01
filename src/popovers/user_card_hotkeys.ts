// The u keyboard shortcut, as zulip/zulip's
// user_card_popover.toggle_sender_info (Apache-2.0): it shows the
// selected message's sender's card, whose first item takes focus.
// The open card closes on u itself, since it takes the keys.

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import type {MessageActions} from "../message_actions/message_actions.ts";
import type {AppState} from "../state/types.ts";

import {toggle_popover} from "./popover_state.ts";

// Where the card opens: the sender's avatar, or, for a message
// without one, its content.
function sender_anchor(message_id: number): HTMLElement | undefined {
    const row = document.querySelector<HTMLElement>(
        `.message-row[data-message-id="${CSS.escape(String(message_id))}"]`,
    );
    return (
        row?.querySelector<HTMLElement>(".message-avatar") ??
        row?.querySelector<HTMLElement>(".message-body") ??
        row ??
        undefined
    );
}

export function use_user_card_hotkeys(
    message_actions: Pick<MessageActions, "selected_id">,
    state: Pick<AppState, "messages">,
): void {
    use_hotkeys({
        keys: ["U"],
        priority: hotkey_priority.feed,
        run() {
            const message_id = message_actions.selected_id();
            const message = message_id === undefined ? undefined : state.messages[message_id];
            const anchor = message === undefined ? undefined : sender_anchor(message.id);
            if (message === undefined || anchor === undefined) {
                return false;
            }
            toggle_popover({
                kind: "user_card",
                user_id: message.sender_id,
                message_id: message.id,
                anchor,
                placement: "bottom-start",
            });
            return true;
        },
    });
}
