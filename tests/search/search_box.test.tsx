import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {format_iso_date} from "../../src/dates.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import {create_search_window} from "../../src/search/create_search_window.tsx";
import {SearchBox} from "../../src/search/search_box.tsx";
import {term_without_user} from "../../src/search/search_pill.tsx";
import {split_matches} from "../../src/search/search_results.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(async () => {
    Element.prototype.scrollIntoView = vi.fn();
    window.location.hash = "";
    await settle();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
}

function render_box(narrow: Narrow | undefined, state = make_app_state()): HTMLElement {
    rendered = render_with_app(
        () => {
            const search_window = create_search_window(() => narrow);
            return (
                <>
                    <SearchBox narrow={narrow} on_open={search_window.open} />
                    {search_window.view()}
                </>
            );
        },
        {state},
    );
    return rendered.container;
}

function search_window(): HTMLDialogElement | null {
    return document.querySelector<HTMLDialogElement>(".search-window");
}

function field(): HTMLInputElement {
    return document.querySelector<HTMLInputElement>(".search-window-input")!;
}

// Opens the window with nothing in it.
async function open_empty(narrow: Narrow | undefined): Promise<HTMLInputElement> {
    render_box(narrow);
    press(window, "/");
    await settle();
    return field();
}

// Opens the window with the search of the view in it.
async function open_search(narrow: Narrow, state = make_app_state()): Promise<HTMLInputElement> {
    render_box(narrow, state).querySelector<HTMLElement>(".search-box-button")!.click();
    await settle();
    return field();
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

function pills(container: ParentNode | null = search_window()): string[] {
    return [...container!.querySelectorAll(":scope .search-box-pills .search-pill")].map(
        (pill) => pill.textContent,
    );
}

function group_titles(): string[] {
    return [...document.querySelectorAll(".search-results-heading")].map(
        (heading) => heading.textContent,
    );
}

function click_chip(name: string): void {
    [...document.querySelectorAll<HTMLElement>(".search-filter-chip")]
        .find((chip) => chip.textContent === name)!
        .click();
    flush();
}

const denmark_lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};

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

describe("split_matches", () => {
    it("finds the starts of words", () => {
        const matches = (text: string, query: string): string =>
            split_matches(text, query)
                .map((part) => (part.matches ? `[${part.text}]` : part.text))
                .join("");
        expect(matches("New onboarding (tablets)", "tab onb")).toBe("New [onb]oarding ([tab]lets)");
        expect(matches("on onion", "o oni")).toBe("[o]n [oni]on");
        expect(matches("Lunch", "")).toBe("Lunch");
    });
});

describe("SearchBox", () => {
    it("suggests the topics of older messages that arrive while it is open", async () => {
        // The server's list of a channel's topics is not loaded.
        render_box(undefined, make_app_state({topics: {}}));
        press(window, "/");
        await settle();
        const input = field();
        expect(rendered!.actions.calls).toContainEqual(["load_recent_view_history"]);
        type(input, "picni");
        expect(options()).toEqual(["Search all messages for “picni”"]);

        rendered!.update((draft) => {
            draft.messages[40] = make_channel_message({id: 40, stream_id: 9, topic: "picnic"});
            draft.recent_view_history.oldest_message_id = 40;
        });
        // Nothing moves until the user types on.
        expect(options()).toHaveLength(1);
        type(input, "picnic");
        expect(options()[0]).toContain("picnic");
        expect(options()).toHaveLength(2);
    });

    it("keeps the highlight on its topic when a message arrives", async () => {
        const input = await open_search(
            {kind: "combined_feed"},
            make_app_state({
                topics: {
                    9: [
                        {topic: "plan a", max_message_id: 100},
                        {topic: "plan b", max_message_id: 90},
                    ],
                },
            }),
        );
        type(input, "plan");
        press(input, "ArrowDown");
        const highlighted = (): string =>
            document.querySelector("[role=option][aria-selected=true]")!.textContent;
        expect(highlighted()).toBe("plan bDenmark");
        rendered!.update((draft) => {
            draft.topics[9] = [{topic: "plan c", max_message_id: 110}, ...draft.topics[9]!];
        });
        expect(highlighted()).toBe("plan bDenmark");
        // The channel's list of topics, once it is fetched, adds to them.
        rendered!.update((draft) => {
            draft.fetched_topics[9] = true;
        });
        expect(options().join(" ")).toContain("plan c");
    });

    it("names its buttons in tooltips, as the web app", () => {
        const container = render_box({
            kind: "filter",
            terms: [{operator: "search", operand: "lunch", negated: false}],
        });
        const open_button = container.querySelector<HTMLElement>(".search-box-open-button")!;
        expect(open_button.dataset["tooltip"]).toBe("Search");
        expect(open_button.dataset["tooltipHotkey"]).toBe("/");
        const clear = container.querySelector<HTMLElement>(".search-box-clear")!;
        expect(clear.getAttribute("aria-label")).toBe("Exit search");
        expect(clear.dataset["tooltip"]).toBe("Close");
    });

    it("shows a search in the bar, and leaves it with its button", () => {
        const container = render_box({
            kind: "filter",
            terms: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "search", operand: "lunch", negated: false},
            ],
        });
        expect(pills(container)).toEqual(["channel:Denmark"]);
        expect(container.querySelector(".search-box-text")!.textContent).toBe("lunch");
        container.querySelector<HTMLElement>(".search-box-clear")!.click();
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark");
    });

    it("goes back to the searched view with Escape", () => {
        render_box({
            kind: "filter",
            terms: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "search", operand: "lunch", negated: false},
            ],
        });
        press(window, "Escape");
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark");
    });

    it("leaves Escape alone when there is no searched view", () => {
        render_box({kind: "combined_feed"});
        press(window, "Escape");
        expect(window.location.hash).toBe("");
    });

    it.each<[string, Narrow]>([
        [
            "a text search",
            {kind: "filter", terms: [{operator: "search", operand: "lunch", negated: false}]},
        ],
        [
            "unread messages",
            {kind: "filter", terms: [{operator: "is", operand: "unread", negated: false}]},
        ],
    ])("goes to the home view when leaving %s", (_name, narrow) => {
        const container = render_box(narrow);
        container.querySelector<HTMLElement>(".search-box-clear")!.click();
        // The fixture user's home view is Inbox.
        expect(window.location.hash).toBe("#inbox");
    });

    it("names a date pill for a default date, as the web app", () => {
        const today = format_iso_date(new Date());
        const container = render_box({
            kind: "filter",
            terms: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "date", operand: today, negated: false},
            ],
        });
        expect(pills(container)).toEqual(["channel:Denmark", "date:today"]);
    });

    it("marks guests and deactivated people", () => {
        const state = make_app_state();
        state.users[8] = make_user({user_id: 8, full_name: "Polonius", is_guest: true});
        state.users[12] = make_user({user_id: 12, full_name: "Othello", is_active: false});
        const container = render_box(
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

    it("ignores / typed into a text field", () => {
        render_box({kind: "combined_feed"});
        const textarea = document.createElement("textarea");
        document.body.append(textarea);
        textarea.focus();
        expect(press(textarea, "/").defaultPrevented).toBe(false);
        expect(search_window()).toBeNull();
        textarea.remove();
    });

    it("opens with Ctrl+K from a text field, and goes back to it with Escape", async () => {
        render_box({kind: "combined_feed"});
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
        expect(document.activeElement).toBe(field());
        press(field(), "Escape");
        await settle();
        expect(search_window()).toBeNull();
        expect(document.activeElement).toBe(textarea);
        textarea.remove();
    });
});

describe("SearchWindow", () => {
    it("opens with / and narrows to a picked suggestion", async () => {
        const container = render_box({kind: "combined_feed"});
        expect(container.querySelector(".search-box-shortcut")?.textContent).toBe("/");
        expect(press(window, "/").defaultPrevented).toBe(true);
        await settle();
        const input = field();
        expect(document.activeElement).toBe(input);
        expect(options()).toContain("is:starredStarred messages");
        type(input, "is:st");
        expect(options()).toEqual(["is:starredStarred messages"]);
        expect(input.getAttribute("aria-activedescendant")).toBe(
            document.querySelector("[role=option]")!.id,
        );
        press(input, "Enter");
        expect(window.location.hash).toBe("#narrow/is/starred");
        expect(search_window()).toBeNull();
        // The keys are the results' again.
        expect(document.activeElement).toBe(document.body);
    });

    it("keeps what it drew of the suggestions that stay as the user types", async () => {
        const input = await open_empty({kind: "combined_feed"});
        const drawn = (): Element | undefined =>
            [...document.querySelectorAll("[role=option]")].find((option) =>
                option.textContent.startsWith("sender:"),
            )?.firstElementChild?.firstElementChild ?? undefined;
        type(input, "se");
        const before = drawn();
        expect(before).toBeDefined();
        type(input, "sen");
        expect(drawn()).toBe(before);
    });

    it("groups what a word may lead to, places first and messages last", async () => {
        const state = make_app_state({
            topics: {9: [{topic: "Lunch for Hamlet", max_message_id: 5}]},
        });
        render_box({kind: "combined_feed"}, state);
        press(window, "/");
        await settle();
        const input = field();
        type(input, "ham");
        expect(group_titles()).toEqual(["Topics", "People", "Messages"]);
        expect(options()).toEqual([
            "Lunch for HamletDenmark",
            "King HamletDirect messages",
            "King HamletMessages sent",
            "King HamletDirect messages including them",
            "King HamletMessages mentioning them",
            "Search all messages for “ham”",
        ]);
        expect(
            [...document.querySelectorAll(".search-result-match")].map(
                (match) => match.textContent,
            ),
        ).toEqual(["Ham", "Ham", "Ham", "Ham", "Ham"]);
        press(input, "Enter");
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/Lunch.20for.20Hamlet");
    });

    it("follows channels that are added or renamed while it is open", async () => {
        const input = await open_empty({kind: "combined_feed"});
        const channels = (): string[] =>
            options().filter((option) => option.startsWith("Elsinore"));
        type(input, "elsinore");
        expect(channels()).toEqual([]);
        rendered!.update((draft) => {
            draft.channels[90] = make_channel({
                stream_id: 90,
                name: "Elsinore",
                subscriber_count: 0,
                rendered_description: "",
            });
        });
        // Nothing moves until the user types on.
        expect(channels()).toEqual([]);
        type(input, "elsinor");
        expect(channels()).toEqual(["Elsinore"]);
        rendered!.update((draft) => {
            draft.channels[90]!.name = "Elsinore castle";
        });
        type(input, "elsinore");
        expect(channels()).toEqual(["Elsinore castle"]);
        press(input, "Enter");
        expect(window.location.hash).toBe("#narrow/channel/90-Elsinore-castle");
    });

    it("shows a few of each kind, and the rest when asked", async () => {
        const state = make_app_state({
            topics: {
                9: Array.from({length: 8}, (_, index) => ({
                    topic: `plan ${index}`,
                    max_message_id: 100 - index,
                })),
            },
        });
        render_box({kind: "combined_feed"}, state);
        press(window, "/");
        await settle();
        const input = field();
        type(input, "plan");
        expect(options()).toEqual([
            "plan 0Denmark",
            "plan 1Denmark",
            "plan 2Denmark",
            "plan 3Denmark",
            "Show 4 more",
            "Search all messages for “plan”",
        ]);
        for (let presses = 0; presses < 4; presses += 1) {
            press(input, "ArrowDown");
        }
        press(input, "Enter");
        await settle();
        expect(options()).toHaveLength(9);
        // On the first of those it added.
        expect(document.querySelector("[role=option][aria-selected=true]")!.textContent).toBe(
            "plan 4Denmark",
        );
        type(input, "pla");
        expect(options()).toHaveLength(6);
    });

    it("searches all messages for the text", async () => {
        const input = await open_empty({kind: "channel", channel_id: 9});
        type(input, "lunch plans");
        press(input, "Escape");
        expect(window.location.hash).toBe("");
        press(window, "/");
        await settle();
        expect(field().value).toBe("");
        type(field(), "lunch plans");
        expect(options()).toEqual(["Search all messages for “lunch plans”"]);
        press(field(), "Enter");
        expect(window.location.hash).toBe("#narrow/search/lunch.20plans");
    });

    it("searches for the text with Shift+Enter, whatever is highlighted", async () => {
        const input = await open_empty({kind: "combined_feed"});
        type(input, "ham");
        input.dispatchEvent(
            new KeyboardEvent("keydown", {key: "Enter", shiftKey: true, bubbles: true}),
        );
        expect(window.location.hash).toBe("#narrow/search/ham");
    });

    it("suggests the current view first, to search in it", async () => {
        const input = await open_empty(denmark_lunch);
        expect(pills()).toEqual([]);
        expect(group_titles()[0]).toBe("Search in");
        expect(options().slice(0, 2)).toEqual([expect.stringMatching(/^Denmark/), "lunchDenmark"]);
        press(input, "ArrowDown");
        press(input, "ArrowDown");
        press(input, "Enter");
        // It stays open for what to search for.
        expect(window.location.hash).toBe("");
        expect(pills()).toEqual(["channel:Denmark", "topic:lunch"]);
        // The first Backspace focuses the last pill, the next removes it.
        press(input, "Backspace");
        expect(pills()).toEqual(["channel:Denmark", "topic:lunch"]);
        expect(document.activeElement?.textContent).toBe("topic:lunch");
        press(document.activeElement!, "Backspace");
        expect(pills()).toEqual(["channel:Denmark"]);
        expect(document.activeElement).toBe(input);
        type(input, "lu");
        // With a filter, the search comes first, as in the web app.
        expect(options()[0]).toBe("channel:Denmarksearch for lu");
        type(input, "");
        // With nothing typed or highlighted, Enter searches the pills.
        press(input, "Enter");
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark");
    });

    it("adds a suggestion with Tab, without searching yet", async () => {
        const input = await open_empty({kind: "combined_feed"});
        type(input, "is:st");
        press(input, "Tab");
        expect(pills()).toEqual(["is:starred"]);
        expect(input.value).toBe("");
        expect(window.location.hash).toBe("");
        document.querySelector<HTMLElement>(".search-window-field .action-button")!.click();
        expect(window.location.hash).toBe("#narrow/is/starred");
    });

    it("adds and removes filters with its buttons", async () => {
        const input = await open_empty({kind: "combined_feed"});
        type(input, "lunch");
        click_chip("With a link");
        click_chip("Starred");
        expect(pills()).toEqual(["has:link", "is:starred"]);
        click_chip("Starred");
        expect(pills()).toEqual(["has:link"]);
        click_chip("From a person");
        expect(input.value).toBe("lunch sender:");
        type(input, "lunch sender:haml");
        press(input, "Enter");
        expect(pills()).toEqual(["has:link", "sender:King Hamlet"]);
        expect(input.value).toBe("lunch");
        expect(window.location.hash).toBe("");
        press(input, "Enter");
        expect(window.location.hash).toMatch(
            /^#narrow\/has\/link\/sender\/\d+-King-Hamlet\/search\/lunch$/,
        );
    });

    it("leaves out the user's own messages for spectators", async () => {
        const state = make_app_state();
        state.is_spectator = true;
        render_box({kind: "combined_feed"}, state);
        press(window, "/");
        await settle();
        expect(
            [...document.querySelectorAll(".search-filter-chip")].map((chip) => chip.textContent),
        ).toEqual(["In a channel", "From a person", "With a link", "With a file"]);
    });

    it("moves between the pills with the arrow keys", async () => {
        const input = await open_empty(denmark_lunch);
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
        expect(pills()).toEqual(["channel:Denmark", "topic:lunch"]);
        // Typing on a pill goes on in the field.
        press(input, "ArrowLeft");
        press(document.activeElement!, "x");
        expect(document.activeElement).toBe(input);
    });

    it("shakes for an invalid search", async () => {
        const input = await open_empty({kind: "combined_feed"});
        type(input, "is:bogus");
        expect(options()).toEqual([]);
        press(input, "Enter");
        expect(window.location.hash).toBe("");
        const content = document.querySelector(".search-window-content")!;
        expect(content.classList.contains("search-window-shake")).toBe(true);
        content.dispatchEvent(new Event("animationend"));
        flush();
        expect(content.classList.contains("search-window-shake")).toBe(false);
    });

    it("stays in a search with Enter on an emptied field", async () => {
        window.location.hash = "#narrow/search/lunch";
        await settle();
        const input = await open_search({
            kind: "filter",
            terms: [{operator: "search", operand: "lunch", negated: false}],
        });
        expect(input.value).toBe("lunch");
        type(input, "");
        press(input, "Enter");
        await settle();
        expect(search_window()).toBeNull();
        expect(window.location.hash).toBe("#narrow/search/lunch");
    });

    it("stays open when the event of an earlier change comes late", async () => {
        window.location.hash = "#inbox";
        await open_empty(undefined);
        await settle();
        expect(search_window()).not.toBeNull();
    });

    it("closes when the user goes elsewhere", async () => {
        await open_empty({kind: "combined_feed"});
        window.location.hash = "#recent";
        await settle();
        expect(search_window()).toBeNull();
    });

    it("removes a pill with its button", async () => {
        await open_search({
            kind: "filter",
            terms: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "is", operand: "starred", negated: false},
            ],
        });
        search_window()!.querySelector<HTMLElement>(".pill-remove")!.click();
        flush();
        expect(pills()).toEqual(["is:starred"]);
    });

    it("removes one person from a group direct message pill", async () => {
        const input = await open_search({
            kind: "filter",
            terms: [
                {operator: "dm-including", operand: [8, 12], negated: false},
                {operator: "search", operand: "lunch", negated: false},
            ],
        });
        expect(pills()).toEqual(["dm-including:King HamletOthello, the Moor of Venice"]);
        const remove_buttons = (): HTMLElement[] => [
            ...search_window()!.querySelectorAll<HTMLElement>(
                ":scope .search-pill-user .pill-remove",
            ),
        ];
        expect(remove_buttons()).toHaveLength(2);
        remove_buttons()[0]!.click();
        flush();
        expect(document.activeElement).toBe(input);
        // A pill of one person has one button, which removes it.
        expect(pills()).toEqual(["dm-including:Othello, the Moor of Venice"]);
        expect(remove_buttons()).toHaveLength(0);
        // Removing someone does not search until the user asks to.
        expect(window.location.hash).toBe("");
        search_window()!.querySelector<HTMLElement>(".pill-remove")!.click();
        flush();
        expect(pills()).toEqual([]);
        expect(input.value).toBe("lunch");
    });

    it("stays open for an operator to fill in", async () => {
        const input = await open_empty({kind: "combined_feed"});
        type(input, "sen");
        const sender = [...document.querySelectorAll<HTMLElement>("[role=option]")].find((option) =>
            option.textContent.startsWith("sender:Sent by"),
        );
        sender!.click();
        flush();
        expect(input.value).toBe("sender:");
        expect(group_titles()).toEqual(["People"]);
        expect(window.location.hash).toBe("");
    });

    it("moves the highlight with the arrow keys before typing", async () => {
        const input = await open_empty({kind: "combined_feed"});
        expect(input.getAttribute("aria-activedescendant")).toBeNull();
        press(input, "ArrowUp");
        const last = document.querySelector("[role=option][aria-selected=true]")!;
        expect(input.getAttribute("aria-activedescendant")).toBe(last.id);
        expect([...document.querySelectorAll("[role=option]")].at(-1)).toBe(last);
        press(input, "Enter");
        expect(window.location.hash).not.toBe("");
        expect(search_window()).toBeNull();
    });

    it("highlights what the mouse points at once it moves", async () => {
        const input = await open_empty({kind: "combined_feed"});
        type(input, "ham");
        const second = document.querySelectorAll<HTMLElement>("[role=option]")[1]!;
        second.dispatchEvent(new MouseEvent("mouseenter"));
        flush();
        expect(second.getAttribute("aria-selected")).toBe("false");
        second.dispatchEvent(new MouseEvent("mousemove", {bubbles: true}));
        flush();
        expect(second.getAttribute("aria-selected")).toBe("true");
    });

    it("closes with Enter on an empty search, or its button", async () => {
        const container = render_box({kind: "combined_feed"});
        container.querySelector<HTMLElement>(".search-box-open-button")!.click();
        await settle();
        press(field(), "Enter");
        expect(search_window()).toBeNull();
        container.querySelector<HTMLElement>(".search-box-button")!.click();
        await settle();
        type(field(), "x");
        const close = document.querySelector<HTMLElement>(".search-window-close")!;
        expect(close.textContent).toBe("Close Esc");
        close.click();
        flush();
        expect(search_window()).toBeNull();
        expect(window.location.hash).toBe("");
    });
});
