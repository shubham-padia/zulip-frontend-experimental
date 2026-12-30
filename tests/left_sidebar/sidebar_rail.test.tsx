import {createSignal, flush} from "solid-js";
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from "vitest";

import {CARD_CLOSE_DELAY_MS, CARD_OPEN_DELAY_MS} from "../../src/left_sidebar/rail_cards.ts";
import {SidebarRail} from "../../src/left_sidebar/sidebar_rail.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import type {AppState} from "../../src/state/types.ts";
import {remove_unread} from "../../src/state/unread.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const HAMLET_ID = 8;

let rendered: RenderedApp | undefined;

beforeAll(() => {
    // jsdom does not lay out, so it has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
    vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
});

afterEach(() => {
    close_popover();
    rendered?.dispose();
    rendered = undefined;
    vi.useRealTimers();
    vi.unstubAllGlobals();
    window.history.replaceState(null, "", "#");
});

function make_state(overrides: Partial<AppState> = {}): AppState {
    return make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
            13: make_channel({stream_id: 13, name: "Scotland", pin_to_top: true}),
        },
        unread_message_ids: {1: true, 2: true, 3: true, 5: true},
        unread_channel_messages: {
            1: {stream_id: 9, topic: "lunch"},
            2: {stream_id: 9, topic: "lunch"},
            3: {stream_id: 10, topic: "plays"},
        },
        unread_direct_messages: {5: String(HAMLET_ID)},
        unread_direct_message_counts: {[HAMLET_ID]: 1},
        recent_dm_conversations: {[HAMLET_ID]: 5},
        ...overrides,
    });
}

function render_rail(options: {narrow?: Narrow; hash?: string; state?: AppState}): RenderedApp & {
    go_to: (narrow: Narrow) => void;
    on_search: ReturnType<typeof vi.fn>;
} {
    const [narrow, set_narrow] = createSignal<Narrow | undefined>(options.narrow);
    const on_search = vi.fn();
    rendered = render_with_app(
        () => <SidebarRail narrow={narrow()} hash={options.hash ?? ""} on_search={on_search} />,
        {state: options.state ?? make_state()},
    );
    return {
        ...rendered,
        go_to(next) {
            set_narrow(next);
            flush();
        },
        on_search,
    };
}

function sign(name: string): HTMLElement {
    const found = [...rendered!.container.querySelectorAll<HTMLElement>(".rail-sign")].find(
        (candidate) => candidate.querySelector(":scope .rail-sign-name")!.textContent === name,
    );
    return found!;
}

function count_of(name: string): string | undefined {
    return sign(name).querySelector(".rail-sign-count")?.textContent;
}

function sign_names(): (string | null)[] {
    return [...rendered!.container.querySelectorAll(".rail-sign-name")].map(
        (name) => name.textContent,
    );
}

function current_signs(): (string | null)[] {
    return [
        ...rendered!.container.querySelectorAll(":scope .rail-sign[aria-current] .rail-sign-name"),
    ].map((name) => name.textContent);
}

function card(): HTMLElement | null {
    flush();
    return rendered!.container.querySelector<HTMLElement>(".rail-card");
}

function card_rows(): (string | null)[] {
    return [...card()!.querySelectorAll(":scope .row-name")].map((name) => name.textContent);
}

function point(name: string, type: "pointerenter" | "pointerleave", pointer_type = "mouse"): void {
    sign(name).parentElement!.dispatchEvent(new PointerEvent(type, {pointerType: pointer_type}));
}

function press(name: string): void {
    sign(name).click();
    flush();
}

function press_key(key: string): void {
    document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}),
    );
    flush();
}

describe("SidebarRail", () => {
    it("shows signs with what is unread in them", () => {
        render_rail({});
        expect(sign_names()).toEqual(["Inbox", "Recent", "Channels", "Direct", "Search"]);
        expect(count_of("Inbox")).toBe("3 Unread");
        // Not the message in the muted channel.
        expect(count_of("Channels")).toBe("2 Unread");
        expect(count_of("Direct")).toBe("1 Unread");
        expect(count_of("Recent")).toBeUndefined();
    });

    it("marks a mention in the channels, and updates live", () => {
        const {update} = render_rail({});
        update((draft) => {
            draft.unread_mention_ids[1] = true;
        });
        expect(count_of("Channels")).toBe("@2 Unread");
        update((draft) => {
            remove_unread(draft, 1);
            remove_unread(draft, 2);
        });
        expect(count_of("Channels")).toBeUndefined();
    });

    it("shows no numbers that the user's settings hide", () => {
        const state = make_state();
        state.user_settings.web_left_sidebar_unreads_count_summary = false;
        state.user_settings.web_stream_unreads_count_display_policy = "no_channels";
        render_rail({state});
        expect(count_of("Inbox")).toBeUndefined();
        expect(sign("Channels").querySelector(".rail-sign-dot")).not.toBeNull();
        expect(count_of("Channels")).toBe("");
    });

    it("marks where the user is", () => {
        render_rail({hash: "#inbox"});
        expect(current_signs()).toEqual(["Inbox"]);
        rendered!.dispose();
        render_rail({hash: "#recent"});
        expect(current_signs()).toEqual(["Recent"]);
        rendered!.dispose();
        const in_narrow = render_rail({narrow: {kind: "topic", channel_id: 9, topic: "lunch"}});
        expect(current_signs()).toEqual(["Channels"]);
        in_narrow.go_to({kind: "dm", user_ids: [HAMLET_ID]});
        expect(current_signs()).toEqual(["Direct"]);
        in_narrow.go_to({
            kind: "filter",
            terms: [{operator: "is", operand: "dm", negated: false}],
        });
        expect(current_signs()).toEqual(["Direct"]);
        in_narrow.go_to({kind: "combined_feed"});
        expect(current_signs()).toEqual([]);
    });

    it("shows spectators only what they can open", () => {
        const {container} = render_rail({state: make_state({is_spectator: true})});
        expect(sign_names()).toEqual(["Recent", "Channels", "Search"]);
        expect(container.querySelector(".rail-avatar")).toBeNull();
    });

    it("lists the channels while the mouse is on their sign or the card", () => {
        render_rail({narrow: {kind: "channel", channel_id: 9}});
        point("Channels", "pointerenter");
        vi.advanceTimersByTime(CARD_OPEN_DELAY_MS - 1);
        expect(card()).toBeNull();
        vi.advanceTimersByTime(1);
        expect([...card()!.querySelectorAll("h2")].map((title) => title.textContent)).toEqual([
            "Pinned channels",
            "Other",
        ]);
        expect(card_rows()).toEqual(["Scotland", "Denmark", "Verona"]);
        expect(card()!.querySelector(".is-active")!.textContent).toContain("Denmark");
        expect(sign("Channels").getAttribute("aria-expanded")).toBe("true");

        // A moment outside does not close it.
        point("Channels", "pointerleave");
        vi.advanceTimersByTime(CARD_CLOSE_DELAY_MS - 1);
        point("Channels", "pointerenter");
        vi.advanceTimersByTime(CARD_CLOSE_DELAY_MS);
        expect(card()).not.toBeNull();
        point("Channels", "pointerleave");
        vi.advanceTimersByTime(CARD_CLOSE_DELAY_MS);
        expect(card()).toBeNull();
    });

    it("goes from one card to the other, and opens none in passing", () => {
        render_rail({});
        point("Channels", "pointerenter");
        point("Channels", "pointerleave");
        vi.advanceTimersByTime(1000);
        expect(card()).toBeNull();
        // Nor for a finger, whose tap presses the sign.
        point("Channels", "pointerenter", "touch");
        vi.advanceTimersByTime(1000);
        expect(card()).toBeNull();

        point("Channels", "pointerenter");
        vi.advanceTimersByTime(CARD_OPEN_DELAY_MS);
        point("Channels", "pointerleave");
        point("Direct", "pointerenter");
        vi.advanceTimersByTime(CARD_OPEN_DELAY_MS);
        expect(card()!.getAttribute("aria-label")).toBe("Direct");
        expect(card()!.querySelectorAll(":scope .dm-item").length).toBe(1);
    });

    it("holds a card open after a press, with the focus in it", () => {
        render_rail({narrow: {kind: "channel", channel_id: 9}});
        press("Channels");
        expect(document.activeElement!.textContent).toContain("Denmark");
        press_key("ArrowUp");
        expect(document.activeElement!.textContent).toContain("Scotland");
        point("Channels", "pointerleave");
        vi.advanceTimersByTime(1000);
        expect(card()!.getAttribute("aria-label")).toBe("Channels");

        // The other sign shows its card, held as well.
        point("Direct", "pointerenter");
        vi.advanceTimersByTime(CARD_OPEN_DELAY_MS);
        expect(card()!.getAttribute("aria-label")).toBe("Direct");
        expect(card()!.contains(document.activeElement)).toBe(true);
        point("Direct", "pointerleave");
        vi.advanceTimersByTime(1000);
        press_key("Escape");
        expect(card()).toBeNull();
        expect(document.activeElement).toBe(sign("Direct"));

        press("Channels");
        press("Channels");
        expect(card()).toBeNull();

        // A menu that has closed leaves the focus nowhere.
        press("Channels");
        document.activeElement!.remove();
        document.body.dispatchEvent(
            new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true}),
        );
        expect(card()).toBeNull();
        expect(document.activeElement).toBe(sign("Channels"));
    });

    it("keeps a card that was pointed at once the focus is in it", () => {
        render_rail({});
        point("Channels", "pointerenter");
        vi.advanceTimersByTime(CARD_OPEN_DELAY_MS);
        card()!.querySelector<HTMLElement>(".channel-row")!.focus();
        // A press on a heading focuses the card.
        card()!.focus();
        point("Channels", "pointerleave");
        vi.advanceTimersByTime(1000);
        expect(card()).not.toBeNull();
    });

    it("closes the card once the user goes elsewhere", async () => {
        const {container} = render_rail({});
        const outside = document.createElement("button");
        document.body.append(outside);
        press("Direct");
        container
            .querySelector(".rail-card-heading")!
            .dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        expect(card()).not.toBeNull();
        outside.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        expect(card()).toBeNull();

        press("Direct");
        outside.focus();
        expect(card()).toBeNull();

        press("Direct");
        window.location.hash = "#recent";
        await vi.waitFor(() => {
            expect(card()).toBeNull();
        });

        press("Channels");
        card()!.querySelector<HTMLElement>(`.channel-row[data-channel-id="9"]`)!.click();
        expect(card()).toBeNull();
        expect(window.location.hash).toContain("#narrow/channel/9");
        outside.remove();

        // The sign of a view, even of the one that is open.
        for (const name of ["Inbox", "Recent"]) {
            press("Channels");
            sign(name).click();
            expect(card()).toBeNull();
        }
        // Without a card, Esc does nothing here.
        const focused = document.activeElement;
        press_key("Escape");
        expect(document.activeElement).toBe(focused);
    });

    it("keeps the card while a channel's menu is open from it", () => {
        render_rail({});
        point("Channels", "pointerenter");
        vi.advanceTimersByTime(CARD_OPEN_DELAY_MS);
        card()!
            .querySelector(".channel-row")!
            .dispatchEvent(new MouseEvent("contextmenu", {bubbles: true, cancelable: true}));
        flush();
        expect(open_popover()?.kind).toBe("channel");
        point("Channels", "pointerleave");
        point("Direct", "pointerenter");
        vi.advanceTimersByTime(1000);
        expect(card()!.getAttribute("aria-label")).toBe("Channels");
        document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        expect(card()).not.toBeNull();
    });

    it("opens a view's menu, the search, and all conversations", () => {
        const recent_dm_conversations = Object.fromEntries(
            Array.from({length: 20}, (_, index) => [`${HAMLET_ID},${index + 100}`, index + 1]),
        );
        const {on_search} = render_rail({
            state: make_state({recent_dm_conversations}),
        });
        sign("Inbox").dispatchEvent(
            new MouseEvent("contextmenu", {bubbles: true, cancelable: true}),
        );
        flush();
        expect(open_popover()).toMatchObject({kind: "view", view: "inbox"});
        close_popover();

        press("Search");
        expect(on_search).toHaveBeenCalledOnce();

        press("Direct");
        expect(card()!.querySelectorAll(":scope .dm-item").length).toBe(20);
    });

    it("draws the open row of a long list at once", () => {
        // Nothing else comes near the screen.
        vi.stubGlobal(
            "IntersectionObserver",
            class {
                observe = vi.fn();
                unobserve = vi.fn();
                disconnect = vi.fn();
            },
        );
        const channels = Object.fromEntries(
            Array.from({length: 100}, (_, index) => {
                const stream_id = index + 100;
                return [stream_id, make_channel({stream_id, name: `channel ${stream_id}`})];
            }),
        );
        const recent_dm_conversations = Object.fromEntries(
            Array.from({length: 100}, (_, index) => [String(index + 100), 1000 - index]),
        );
        const {go_to} = render_rail({
            narrow: {kind: "channel", channel_id: 199},
            state: make_state({channels, recent_dm_conversations}),
        });
        press("Channels");
        expect(card_rows().length).toBeLessThan(100);
        expect(document.activeElement!.textContent).toContain("channel 199");

        go_to({kind: "dm", user_ids: [199]});
        press("Direct");
        expect(card()!.querySelectorAll(":scope .dm-item").length).toBeLessThan(100);
        expect(document.activeElement!.closest(".dm-item")!.getAttribute("data-dm-key")).toBe(
            "199",
        );
    });

    it("does not let a link be dragged out of a card", () => {
        render_rail({});
        press("Channels");
        const event = new Event("dragstart", {bubbles: true, cancelable: true});
        card()!.querySelector(".channel-row")!.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
    });

    it("says so without any direct messages", () => {
        render_rail({
            state: make_state({
                recent_dm_conversations: {},
                unread_direct_messages: {},
                unread_direct_message_counts: {},
            }),
        });
        press("Direct");
        expect(card()!.textContent).toContain("You have no direct messages yet!");
    });
});
