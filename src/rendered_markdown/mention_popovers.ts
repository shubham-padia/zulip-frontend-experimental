// Clicking a mention in message content opens a popover, as Zulip's
// user_card_popover.ts and user_group_popover.ts do: a user's card
// for a user mention, the group's popover for a group mention, and
// nothing for a wildcard.

import {
    move_popover_anchor,
    open_popover_anchor,
    toggle_popover,
} from "../popovers/popover_state.ts";
import type {AppState} from "../state/types.ts";
import {is_numeric_string} from "../util.ts";

// The message that a mention is in, if any.
function mention_message_id(mention: HTMLElement): number | undefined {
    const message_id = mention.closest<HTMLElement>("[data-message-id]")?.dataset["messageId"];
    return message_id === undefined ? undefined : Number(message_id);
}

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
    if (user_mention !== null && user_id !== undefined && is_numeric_string(user_id)) {
        // A user the client does not know gets the "Unknown user"
        // card. The message is the card's context, for "Reply
        // mentioning user".
        toggle_popover({
            kind: "user_card",
            user_id: Number(user_id),
            message_id: mention_message_id(user_mention),
            anchor: user_mention,
            placement: "right-start",
        });
        return true;
    }
    const group_mention = target.closest<HTMLElement>(".user-group-mention");
    const group_id = group_mention?.dataset["userGroupId"];
    if (group_mention !== null && group_id !== undefined && is_numeric_string(group_id)) {
        // A deleted group has no popover.
        if (state.user_groups[Number(group_id)] === undefined) {
            return false;
        }
        toggle_popover({
            kind: "user_group",
            group_id: Number(group_id),
            message_id: mention_message_id(group_mention),
            anchor: group_mention,
            placement: "right-start",
        });
        return true;
    }
    return false;
}

const MENTION_SELECTOR = ".user-mention, .user-group-mention";

// When content is drawn again, such as after a rename, a popover
// open from one of its mentions moves to the same mention in the new
// content: the one at the same place, naming the same user or group.
// So a second click on the mention still closes the popover.
export function move_mention_popover(previous: Element, content: Element): void {
    const anchor = open_popover_anchor();
    if (!(anchor instanceof HTMLElement) || !previous.contains(anchor)) {
        return;
    }
    const index = [...previous.querySelectorAll(MENTION_SELECTOR)].indexOf(anchor);
    const mention = content.querySelectorAll<HTMLElement>(MENTION_SELECTOR)[index];
    if (
        index === -1 ||
        mention === undefined ||
        mention.dataset["userId"] !== anchor.dataset["userId"] ||
        mention.dataset["userGroupId"] !== anchor.dataset["userGroupId"]
    ) {
        return;
    }
    move_popover_anchor(anchor, mention);
}
