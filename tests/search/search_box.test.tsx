import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {Narrow} from "../../src/narrow_url.ts";
import {format_date_operand} from "../../src/search/date_suggestions.ts";
import {SearchBox} from "../../src/search/search_box.tsx";
import {term_without_user} from "../../src/search/search_pill.tsx";
import {make_app_state, make_user} from "../fixtures/app_state.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    window.location.hash = "";
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
}

function render_box(
    narrow: Narrow | undefined,
    state = make_app_state(),
): {
    input: HTMLInputElement;
    container: HTMLElement;
} {
    rendered = render_with_app(() => <SearchBox narrow={narrow} />, {state});
    const input = rendered.container.querySelector<HTMLInputElement>(".search-box-input")!;
    return {input, container: rendered.container};
}

function press(target: EventTarget, key: string): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true});
    target.dispatchEvent(event);
    flush();
    return event;
}

function type(input: HTMLInputElement, text: string): void {
    input.value = text;
    input.setSelectionRange(text.length, text.length);
    input.dispatchEvent(new Event("input", {bubbles: true}));
    flush();
}

function options(): string[] {
    return [...document.querySelectorAll("[role=option]")].map((option) => option.textContent);
}

function pills(container: HTMLElement): string[] {
    return [...container.querySelectorAll(":scope .search-box-pills .search-pill")].map(
        (pill) => pill.textContent,
    );
}

describe("term_without_user", () => {
    it("removes one person from a group direct message term", () => {
        expect(term_without_user({operator: "dm", operand: [8, 12], negated: true}, 8)).toEqual({
            operator: "dm",
            operand: [12],
            negated: true,
        });
        expect(
            term_without_user({operator: "dm-including", operand: [8], negated: false}, 8),
        ).toBeUndefined();
        expect(
            term_without_user({operator: "sender", operand: 8, negated: false}, 8),
        ).toBeUndefined();
    });
});

describe("SearchBox", () => {
    it("names its buttons in tooltips, as the web app", async () => {
        const {container} = render_box({kind: "combined_feed"});
        vi.useFakeTimers();
        const tooltip_after = (button: HTMLElement, ms: number): string | undefined => {
            button.dispatchEvent(new PointerEvent("pointerenter", {bubbles: true}));
            vi.advanceTimersByTime(ms);
            flush();
            const text = document.querySelector(".tooltip")?.textContent;
            button.dispatchEvent(new PointerEvent("pointerleave"));
            flush();
            return text;
        };
        const open_button = container.querySelector<HTMLElement>(".search-box-open-button")!;
        expect(tooltip_after(open_button, 380)).toBe("Search/");
        vi.useRealTimers();
        press(window, "/");
        await settle();
        vi.useFakeTimers();
        const clear = container.querySelector<HTMLElement>(".search-box-clear")!;
        expect(clear.getAttribute("aria-label")).toBe("Exit search");
        expect(tooltip_after(clear, 100)).toBeUndefined();
        expect(tooltip_after(clear, 750)).toBe("Close");
        vi.useRealTimers();
    });

    it("opens with / and narrows to a picked suggestion", async () => {
        const {input, container} = render_box({kind: "combined_feed"});
        expect(container.querySelector(".search-box-shortcut")?.textContent).toBe("/");
        const event = press(window, "/");
        expect(event.defaultPrevented).toBe(true);
        await settle();
        expect(document.activeElement).toBe(input);
        expect(options()).toContain("is:starredStarred messages");
        type(input, "is:st");
        expect(options()).toEqual(["is:starredStarred messages"]);
        expect(input.getAttribute("aria-activedescendant")).not.toBeNull();
        press(input, "Enter");
        expect(window.location.hash).toBe("#narrow/is/starred");
        expect(pills(container)).toEqual(["is:starred"]);
    });

    it("keeps what it drew of the suggestions that stay as the user types", async () => {
        const {input} = render_box({kind: "combined_feed"});
        press(document.body, "/");
        await settle();
        const drawn = (): Element | undefined =>
            [...document.querySelectorAll("[role=option]")].find((option) =>
                option.textContent.startsWith("sender:"),
            )?.firstElementChild?.firstElementChild ?? undefined;
        type(input, "se");
        await settle();
        const before = drawn();
        expect(before).toBeDefined();
        type(input, "sen");
        await settle();
        expect(drawn()).toBe(before);
    });

    it("shows the suggestions outside the navbar's glass, under the field", async () => {
        const {input, container} = render_box({kind: "combined_feed"});
        const field = container.querySelector<HTMLElement>(".search-box-field")!;
        field.getBoundingClientRect = () => new DOMRect(100, 8, 300, 36);
        press(window, "/");
        await settle();
        const list = document.querySelector("[role=listbox]")!;
        expect(input.getAttribute("aria-controls")).toBe(list.id);
        expect(container.contains(list)).toBe(false);
        const layer = list.closest<HTMLElement>(".search-box-suggestions-layer")!;
        expect(layer.style.getPropertyValue("top")).toBe("44px");
        expect(layer.style.getPropertyValue("left")).toBe("100px");
        expect(layer.style.getPropertyValue("width")).toBe("300px");
        press(input, "Escape");
        expect(document.querySelector("[role=listbox]")).toBeNull();
    });

    it("ignores / typed into a text field", () => {
        render_box({kind: "combined_feed"});
        const textarea = document.createElement("textarea");
        document.body.append(textarea);
        textarea.focus();
        expect(press(textarea, "/").defaultPrevented).toBe(false);
        textarea.remove();
    });

    it("opens with Ctrl+K, even from a text field", async () => {
        const {input} = render_box({kind: "combined_feed"});
        const textarea = document.createElement("textarea");
        document.body.append(textarea);
        textarea.focus();
        const event = new KeyboardEvent("keydown", {
            key: "k",
            code: "KeyK",
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
        });
        textarea.dispatchEvent(event);
        flush();
        expect(event.defaultPrevented).toBe(true);
        await settle();
        expect(document.activeElement).toBe(input);
        textarea.remove();
    });

    it("searches for free text with Enter", async () => {
        const {input} = render_box({kind: "channel", channel_id: 9});
        press(window, "/");
        await settle();
        type(input, "lunch plans");
        press(input, "Escape");
        expect(window.location.hash).toBe("");
        press(window, "/");
        await settle();
        type(input, "lunch plans");
        // The first suggestion, the search itself, is highlighted. As
        // in the web app, it searches all messages, not just the view.
        press(input, "Enter");
        expect(window.location.hash).toBe("#narrow/search/lunch.20plans");
    });

    it("suggests the current view first, and removes the last pill with Backspace", async () => {
        const {input, container} = render_box({kind: "topic", channel_id: 9, topic: "lunch"});
        press(window, "/");
        await settle();
        expect(pills(container)).toEqual([]);
        expect(options().slice(0, 2)).toEqual([
            "channel:DenmarkMessages in Denmark",
            "Denmark > lunch",
        ]);
        press(input, "ArrowDown");
        press(input, "ArrowDown");
        press(input, "Enter");
        expect(pills(container)).toEqual(["channel:Denmark", "topic:lunch"]);
        // The first Backspace focuses the last pill, the next removes it.
        press(input, "Backspace");
        expect(pills(container)).toEqual(["channel:Denmark", "topic:lunch"]);
        expect(document.activeElement?.textContent).toBe("topic:lunch");
        press(document.activeElement!, "Backspace");
        expect(pills(container)).toEqual(["channel:Denmark"]);
        expect(document.activeElement).toBe(input);
        type(input, "lu");
        expect(options()[0]).toBe("channel:Denmarksearch for lu");
        type(input, "");
        // With nothing typed or highlighted, Enter searches the pills.
        press(input, "Enter");
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark");
    });

    it("moves between the pills with the arrow keys", async () => {
        const {input, container} = render_box({kind: "topic", channel_id: 9, topic: "lunch"});
        press(window, "/");
        await settle();
        press(input, "ArrowDown");
        press(input, "ArrowDown");
        press(input, "Enter");
        type(input, "ab");
        input.setSelectionRange(1, 1);
        // Away from the start of the field, the arrows move the caret.
        expect(press(input, "ArrowLeft").defaultPrevented).toBe(false);
        input.setSelectionRange(0, 0);
        press(input, "ArrowLeft");
        expect(document.activeElement?.textContent).toBe("topic:lunch");
        press(document.activeElement!, "ArrowLeft");
        expect(document.activeElement?.textContent).toBe("channel:Denmark");
        press(document.activeElement!, "ArrowLeft");
        expect(document.activeElement?.textContent).toBe("channel:Denmark");
        press(document.activeElement!, "ArrowRight");
        press(document.activeElement!, "ArrowRight");
        expect(document.activeElement).toBe(input);
        expect(pills(container)).toEqual(["channel:Denmark", "topic:lunch"]);
        // Typing on a pill goes on in the field.
        press(input, "ArrowLeft");
        press(document.activeElement!, "x");
        expect(document.activeElement).toBe(input);
    });

    it("shakes for an invalid search", async () => {
        const {input, container} = render_box({kind: "combined_feed"});
        press(window, "/");
        await settle();
        type(input, "is:bogus");
        expect(options()).toEqual([]);
        press(input, "Enter");
        expect(window.location.hash).toBe("");
        const field = container.querySelector(".search-box-field")!;
        expect(field.classList.contains("search-box-shake")).toBe(true);
        field.dispatchEvent(new Event("animationend"));
        flush();
        expect(field.classList.contains("search-box-shake")).toBe(false);
    });

    it("keeps a search in the bar, and leaves it with Escape", () => {
        const {input, container} = render_box({
            kind: "filter",
            terms: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "search", operand: "lunch", negated: false},
            ],
        });
        expect(pills(container)).toEqual(["channel:Denmark"]);
        expect(input.value).toBe("lunch");
        input.focus();
        flush();
        press(input, "Escape");
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark");
    });

    it("stays in a search with Enter on an emptied field", async () => {
        const {input} = render_box({
            kind: "filter",
            terms: [{operator: "search", operand: "lunch", negated: false}],
        });
        window.location.hash = "#narrow/search/lunch";
        input.focus();
        flush();
        type(input, "");
        press(input, "Enter");
        await settle();
        expect(document.activeElement).toBe(input);
        expect(window.location.hash).toBe("#narrow/search/lunch");
    });

    it("leaves the arrow keys to the results after a search", async () => {
        const {input, container} = render_box({kind: "combined_feed"});
        press(window, "/");
        await settle();
        type(input, "castle");
        press(input, "ArrowDown");
        expect(document.activeElement).toBe(input);
        press(input, "Enter");
        await settle();
        const event = press(input, "ArrowUp");
        expect(event.defaultPrevented).toBe(false);
        expect(document.activeElement).toBe(document.body);
        expect(container.querySelector(".search-box-expanded")).toBeNull();
    });

    it("closes when the user goes elsewhere, but not after its own search", async () => {
        const {input, container} = render_box(undefined);
        press(window, "/");
        await settle();
        type(input, "castle");
        press(input, "Enter");
        await settle();
        expect(window.location.hash).toBe("#narrow/search/castle");
        expect(document.activeElement).toBe(input);

        // A focused pill closes it too.
        type(input, "sender:me");
        press(input, "Enter");
        await settle();
        press(input, "Backspace");
        expect(document.activeElement?.classList.contains("search-pill")).toBe(true);
        window.location.hash = "#recent";
        await settle();
        expect(document.activeElement).toBe(document.body);
        expect(container.querySelector(".search-box-expanded")).toBeNull();
        expect(pills(container)).toEqual([]);
        expect(input.value).toBe("");
    });

    it("names a date pill for a default date, as the web app", () => {
        const today = format_date_operand(new Date());
        const {container} = render_box({
            kind: "filter",
            terms: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "date", operand: today, negated: false},
            ],
        });
        expect(pills(container)).toEqual(["channel:Denmark", "date:today"]);
    });

    it("keeps unread messages in the bar, and leaves them for the home view", () => {
        const {input, container} = render_box({
            kind: "filter",
            terms: [{operator: "is", operand: "unread", negated: false}],
        });
        expect(pills(container)).toEqual(["is:unread"]);
        input.focus();
        flush();
        press(input, "Escape");
        expect(window.location.hash).toBe("#inbox");
    });

    it("goes to the home view when leaving a search with no view", () => {
        const {input} = render_box({
            kind: "filter",
            terms: [{operator: "search", operand: "lunch", negated: false}],
        });
        input.focus();
        flush();
        press(input, "Escape");
        // The fixture user's home view is Inbox.
        expect(window.location.hash).toBe("#inbox");
    });

    it("removes a pill with its button", async () => {
        const {input, container} = render_box({kind: "topic", channel_id: 9, topic: "lunch"});
        press(window, "/");
        await settle();
        press(input, "ArrowDown");
        press(input, "ArrowDown");
        press(input, "Enter");
        container.querySelector<HTMLElement>(".pill-remove")!.click();
        flush();
        expect(pills(container)).toEqual(["topic:lunch"]);
    });

    it("removes one person from a group direct message pill", () => {
        const {input, container} = render_box({
            kind: "filter",
            terms: [
                {operator: "dm-including", operand: [8, 12], negated: false},
                {operator: "search", operand: "lunch", negated: false},
            ],
        });
        expect(pills(container)).toEqual(["dm-including:King HamletOthello, the Moor of Venice"]);
        const remove_buttons = (): HTMLElement[] => [
            ...container.querySelectorAll<HTMLElement>(":scope .search-pill-user .pill-remove"),
        ];
        expect(remove_buttons()).toHaveLength(2);
        remove_buttons()[0]!.click();
        flush();
        expect(document.activeElement).toBe(input);
        // A pill of one person has one button, which removes it.
        expect(pills(container)).toEqual(["dm-including:Othello, the Moor of Venice"]);
        expect(remove_buttons()).toHaveLength(0);
        // Removing someone does not search until the user asks to.
        expect(window.location.hash).toBe("");
        container.querySelector<HTMLElement>(".pill-remove")!.click();
        flush();
        expect(pills(container)).toEqual([]);
        expect(input.value).toBe("lunch");
    });

    it("marks guests and deactivated people", () => {
        const state = make_app_state();
        state.users[8] = make_user({user_id: 8, full_name: "Polonius", is_guest: true});
        state.users[12] = make_user({user_id: 12, full_name: "Othello", is_active: false});
        const {container} = render_box(
            {
                kind: "filter",
                terms: [{operator: "dm-including", operand: [8, 12], negated: false}],
            },
            state,
        );
        expect(pills(container)).toEqual(["dm-including:Polonius (guest)Othello"]);
        expect(
            container.querySelector(":scope .search-pill-deactivated-user .search-pill-value")!
                .textContent,
        ).toBe("Othello");
    });

    it("keeps the suggestions open for an operator to fill in", async () => {
        const {input} = render_box({kind: "combined_feed"});
        press(window, "/");
        await settle();
        type(input, "sen");
        const sender = [...document.querySelectorAll<HTMLElement>("[role=option]")].find((option) =>
            option.textContent.startsWith("sender:Sent by"),
        );
        sender!.click();
        flush();
        expect(input.value).toBe("sender:");
        expect(options()[0]).toMatch(/^sender:/);
        expect(window.location.hash).toBe("");
    });

    it("moves the highlight with the arrow keys before typing", async () => {
        const {input} = render_box({kind: "combined_feed"});
        press(window, "/");
        await settle();
        expect(input.getAttribute("aria-activedescendant")).toBeNull();
        press(input, "ArrowUp");
        expect(input.getAttribute("aria-activedescendant")).not.toBeNull();
        press(input, "Enter");
        expect(window.location.hash).toBe("#narrow/has/reaction");
        expect(options()).toEqual([]);
    });

    it("leaves with Enter on an empty search, or the clear button", async () => {
        const {input, container} = render_box({kind: "combined_feed"});
        container.querySelector<HTMLElement>(".search-box-open-button")!.click();
        await settle();
        expect(document.activeElement).toBe(input);
        press(input, "Enter");
        expect(document.activeElement).not.toBe(input);
        container.querySelector<HTMLElement>(".search-box-field")!.click();
        await settle();
        type(input, "x");
        container.querySelector<HTMLElement>(".search-box-clear")!.click();
        flush();
        expect(input.value).toBe("");
        expect(window.location.hash).toBe("");
    });
});
