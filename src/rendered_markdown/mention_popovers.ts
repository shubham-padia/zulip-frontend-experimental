// Clicking a mention in message content opens a popover, as Zulip's
// user_card_popover.ts does: a user's card for a user mention, and
// nothing for a wildcard.

import {toggle_popover} from "../popovers/popover_state.ts";
import type {AppState} from "../state/types.ts";

// Whether the click was on a mention that opens a popover.
export function open_mention_popover(target: Element, state: Pick<AppState, "users">): boolean {
    // As Zulip's mouse_drag.is_drag: a click that ends a text
    // selection selects text.
    if (document.getSelection()?.type === "Range") {
        return false;
    }
    const user_mention = target.closest<HTMLElement>(".user-mention");
    const user_id = user_mention?.dataset["userId"];
    if (user_mention !== null && user_id !== undefined && /^\d+$/.test(user_id)) {
        if (state.users[Number(user_id)] === undefined) {
            return false;
        }
        toggle_popover({
            kind: "user_card",
            user_id: Number(user_id),
            anchor: user_mention,
            placement: "right-start",
        });
        return true;
    }
    return false;
}
