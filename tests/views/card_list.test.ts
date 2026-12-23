// @vitest-environment jsdom

import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {
    is_click_in_message,
    move_card_focus,
    scroll_to_rest_of_card,
} from "../../src/views/card_list.ts";

// A list 100px tall, whose first card is 250px tall. jsdom lays
// nothing out, so the boxes are given here.
let scroll_top = 0;
let list: HTMLElement;
let cards: HTMLElement[];

function box(top: number, height: number): DOMRect {
    return new DOMRect(0, top, 300, height);
}

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    scroll_top = 0;
    document.body.innerHTML =
        "<div style='overflow-y: auto'><article tabindex='0'><p>Long</p></article><article tabindex='0'>Short</article></div>";
    list = document.querySelector("div")!;
    cards = [...document.querySelectorAll<HTMLElement>("article")];
    vi.spyOn(list, "clientHeight", "get").mockReturnValue(100);
    vi.spyOn(list, "getBoundingClientRect").mockReturnValue(box(0, 100));
    vi.spyOn(cards[0]!, "getBoundingClientRect").mockImplementation(() => box(-scroll_top, 250));
    vi.spyOn(cards[1]!, "getBoundingClientRect").mockImplementation(() =>
        box(250 - scroll_top, 50),
    );
    list.scrollBy = (options) => {
        scroll_top += typeof options === "object" ? (options.top ?? 0) : 0;
    };
});

afterEach(() => {
    document.body.replaceChildren();
});

it("scrolls through a long card before going to the next", () => {
    cards[0]!.focus();
    move_card_focus(cards, "down");
    expect(scroll_top).toBe(100);
    move_card_focus(cards, "down");
    expect(scroll_top).toBe(150);
    expect(document.activeElement).toBe(cards[0]);
    move_card_focus(cards, "down");
    expect(document.activeElement).toBe(cards[1]);

    cards[0]!.focus();
    move_card_focus(cards, "up");
    expect(scroll_top).toBe(50);
    move_card_focus(cards, "up");
    expect(scroll_top).toBe(0);
    move_card_focus(cards, "up");
    expect(document.activeElement).toBe(cards[0]);
    // Only up and down go through a card.
    expect(scroll_to_rest_of_card(cards[0]!, "left")).toBe(false);
});

it("goes to the first or last card when none has the focus", () => {
    move_card_focus(cards, "down");
    expect(document.activeElement).toBe(cards[0]);
    cards[0]!.blur();
    move_card_focus(cards, "up");
    expect(document.activeElement).toBe(cards[1]);
    move_card_focus([], "up");
    expect(document.activeElement).toBe(cards[1]);
});

it("tells clicks in the message from clicks on the card", () => {
    const seen: boolean[] = [];
    list.addEventListener("click", (event) => {
        seen.push(is_click_in_message(event));
    });
    cards[0]!.innerHTML = "<p>Text</p><button>Copy</button><img>";
    cards[0]!.querySelector("img")!.addEventListener("click", (event) => {
        event.preventDefault();
    });
    for (const selector of [":scope p", ":scope button", ":scope img"]) {
        cards[0]!
            .querySelector(selector)!
            .dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true}));
    }
    expect(seen).toEqual([false, true, true]);

    document.getSelection()?.selectAllChildren(cards[0]!);
    cards[0]!.click();
    expect(seen.at(-1)).toBe(true);
    document.getSelection()?.removeAllRanges();
});
