// Lists of messages as cards, such as drafts, scheduled messages and
// a message's edits, as zulip/zulip's messages_overlay_ui.ts
// (Apache-2.0).

import type {GridKey} from "./grid_navigation.ts";

// At a fractional scroll position a card can seem to end a fraction
// of a pixel outside the list, however far it scrolls.
const scroll_threshold_px = 1;

function scroll_container_of(element: HTMLElement): HTMLElement | undefined {
    for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
        if (/^(auto|scroll)$/.test(getComputedStyle(parent).overflowY)) {
            return parent;
        }
    }
    return undefined;
}

// Scrolls to more of a card that goes on past the edge of the list,
// at most by the list's height, so that a long message can be read
// with the arrow keys before the next one takes the focus. Returns
// whether it scrolled.
export function scroll_to_rest_of_card(card: HTMLElement, key: GridKey | undefined): boolean {
    const container = key === "up" || key === "down" ? scroll_container_of(card) : undefined;
    if (container === undefined) {
        return false;
    }
    const card_box = card.getBoundingClientRect();
    const box = container.getBoundingClientRect();
    const hidden = key === "down" ? card_box.bottom - box.bottom : box.top - card_box.top;
    if (hidden <= scroll_threshold_px) {
        return false;
    }
    const distance = Math.min(container.clientHeight, hidden);
    container.scrollBy({top: key === "down" ? distance : -distance});
    return true;
}

// Moves the focus up or down the cards, which take it themselves:
// from the one that has it, or has it inside, or else to the last or
// the first.
export function move_card_focus(cards: HTMLElement[], key: "up" | "down"): void {
    const index = cards.findIndex((card) => card.contains(document.activeElement));
    const current = cards[index];
    if (current !== undefined && scroll_to_rest_of_card(current, key)) {
        return;
    }
    const next =
        current === undefined
            ? cards.at(key === "up" ? -1 : 0)
            : cards[index + (key === "up" ? -1 : 1)];
    next?.focus({preventScroll: true});
    next?.scrollIntoView({block: "nearest"});
}

// Whether a click on a card was for something in its message, such as
// a link, an image or a spoiler, or ended a selection of its text, and
// was not for the card.
export function is_click_in_message(event: MouseEvent): boolean {
    return (
        event.defaultPrevented ||
        document.getSelection()?.type === "Range" ||
        (event.target instanceof Element && event.target.closest("a, button") !== null)
    );
}
