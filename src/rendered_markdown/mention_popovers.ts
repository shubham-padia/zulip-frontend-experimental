// Clicking a mention in message content opens a popover, as Zulip's
// user_card_popover.ts and user_group_popover.ts do: a user's card
// for a user mention, the group's popover for a group mention, and
// nothing for a wildcard.

import {toggle_popover} from "../popovers/popover_state.ts";
import type {AppState} from "../state/types.ts";

// Whether the click was on a mention that opens a popover.
export function open_mention_popover(
    target: Element,
    state: Pick<AppState, "users" | "user_groups">,
): boolean {
    // As Zulip's mouse_drag.is_drag: a click that ends a text
    // selection selects text.
    if (document.getSelection()?.type === "Range") {
        return false;
    }
    const user_mention = target.closest<HTMLElement>(".user-mention");
    const user_id = user_mention?.dataset["userId"];
    if (user_mention !== null && user_id !== undefined && /^\d+$/.test(user_id)) {
        // A user the client does not know gets the "Unknown user"
        // card. The message is the card's context, for "Reply
        // mentioning user".
        const message_id =
            user_mention.closest<HTMLElement>("[data-message-id]")?.dataset["messageId"];
        toggle_popover({
            kind: "user_card",
            user_id: Number(user_id),
            message_id: message_id === undefined ? undefined : Number(message_id),
            anchor: user_mention,
            placement: "right-start",
        });
        return true;
    }
    const group_mention = target.closest<HTMLElement>(".user-group-mention");
    const group_id = group_mention?.dataset["userGroupId"];
    if (group_mention !== null && group_id !== undefined && /^\d+$/.test(group_id)) {
        // A deleted group has no popover.
        if (state.user_groups[Number(group_id)] === undefined) {
            return false;
        }
        toggle_popover({
            kind: "user_group",
            group_id: Number(group_id),
            anchor: group_mention,
            placement: "right-start",
        });
        return true;
    }
    return false;
}
