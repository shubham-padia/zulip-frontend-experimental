// @vitest-environment jsdom

// As the parts of zulip/zulip's web/tests/recent_view.test.cjs and
// inbox's focus code about going back to a view (Apache-2.0).

import {createRoot, createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {AppState} from "../../src/state/types.ts";
import type {ViewPositionTracker} from "../../src/views/view_position.ts";
import {
    create_kept_value,
    use_first_row_focus,
    use_view_position,
} from "../../src/views/view_position.ts";
import {make_app_state} from "../fixtures/app_state.ts";

const VIEW_HEIGHT = 400;
const ROW_HEIGHT = 100;

let disposers: (() => void)[] = [];

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    for (const dispose of disposers) {
        dispose();
    }
    disposers = [];
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

function set_rect(element: Element, rect: () => {top: number; height: number}): void {
    element.getBoundingClientRect = () => {
        const {top, height} = rect();
        return new DOMRect(0, top, 800, height);
    };
}

// A view with a row of two columns for each topic, named like
// "9:lunch", for each direct message conversation, named like "8,11",
// or for a section's header, named like "#dms".
function make_view(names: string[]): HTMLElement {
    const view = document.createElement("main");
    view.innerHTML = '<input class="view-search"><button class="view-filter">Filter</button>';
    set_rect(view, () => ({top: 0, height: VIEW_HEIGHT}));
    for (const [index, name] of names.entries()) {
        const row = document.createElement("div");
        row.dataset["navRow"] = "";
        const [channel_id = "", topic] = name.split(":", 2);
        if (topic !== undefined) {
            row.dataset["channelId"] = channel_id;
            row.dataset["topic"] = topic;
        } else if (!name.startsWith("#")) {
            row.dataset["userIds"] = name;
        }
        const controls = name.startsWith("#") ? ` aria-controls="${name.slice(1)}"` : "";
        row.innerHTML =
            `<button data-nav-col${controls} data-name="${name}">Open</button>` +
            `<button data-nav-col data-name="${name} menu">Menu</button>`;
        set_rect(row, () => ({top: index * ROW_HEIGHT - view.scrollTop, height: ROW_HEIGHT}));
        view.append(row);
    }
    document.body.append(view);
    return view;
}

function focused(): string | undefined {
    return document.activeElement instanceof HTMLElement
        ? document.activeElement.dataset["name"]
        : undefined;
}

function focus(name: string): void {
    document.querySelector<HTMLElement>(`[data-name="${CSS.escape(name)}"]`)!.focus();
}

function scroll(view: HTMLElement, scroll_top: number): void {
    view.scrollTop = scroll_top;
    view.dispatchEvent(new Event("scroll"));
}

type MountedView = {
    view: HTMLElement;
    tracker: ViewPositionTracker;
    set_name: (name: string) => void;
    set_search: (search: string) => void;
    unmount: () => void;
};

function open_view(state: AppState, names: string[]): MountedView {
    const view = make_view(names);
    return createRoot((dispose) => {
        const [name, set_name] = createSignal("inbox");
        const [search, set_search] = createSignal("");
        const tracker = use_view_position({state, name, search, view: () => view});
        const unmount = (): void => {
            dispose();
            view.remove();
        };
        disposers.push(unmount);
        return {
            view,
            tracker,
            set_name(value: string) {
                set_name(value);
                flush();
            },
            set_search(value: string) {
                set_search(value);
                flush();
            },
            unmount,
        };
    });
}

function open_settled_view(state: AppState, names: string[]): MountedView {
    const mounted = open_view(state, names);
    flush();
    return mounted;
}

const rows = ["#dms", "8,11", "9:lunch", "9:dinner", "9:plans", "10:plays", "10:sets", "10:props"];

describe("use_view_position", () => {
    it("goes back to the row and the scroll position", () => {
        const state = make_app_state();
        const first = open_settled_view(state, rows);
        expect(first.view.scrollTop).toBe(0);
        expect(focused()).toBeUndefined();
        focus("9:dinner menu");
        scroll(first.view, 200);
        first.unmount();

        const second = open_settled_view(state, rows);
        expect(second.view.scrollTop).toBe(200);
        expect(focused()).toBe("9:dinner menu");
    });

    it.each(["#dms", "8,11", "9:lunch"])("finds %s where it moved to", (name) => {
        const state = make_app_state();
        open_settled_view(state, rows);
        focus(name);
        disposers.pop()!();

        open_settled_view(state, ["10:new", ...rows.toReversed()]);
        expect(focused()).toBe(name);
    });

    it("finds a topic whose name changed its case", () => {
        const state = make_app_state();
        const first = open_settled_view(state, rows);
        focus("9:lunch");
        first.unmount();
        open_settled_view(state, ["9:plans", "9:LUNCH"]);
        expect(focused()).toBe("9:LUNCH");
    });

    it("takes the row in the place of one that is gone or far", () => {
        const state = make_app_state();
        const first = open_settled_view(state, rows);
        focus("9:lunch");
        first.unmount();
        const second = open_settled_view(
            state,
            rows.filter((name) => name !== "9:lunch"),
        );
        expect(focused()).toBe("9:dinner");
        second.unmount();

        const many = Array.from({length: 12}, (_, index) => `10:new ${index}`);
        const third = open_settled_view(state, [...many, "9:dinner"]);
        expect(focused()).toBe("10:new 2");
        third.unmount();

        const fourth = open_settled_view(state, ["9:plans"]);
        expect(focused()).toBe("9:plans");
        fourth.unmount();
        open_settled_view(state, []);
        expect(focused()).toBeUndefined();
    });

    it("keeps the positions of each view and session apart", () => {
        const state = make_app_state();
        const mounted = open_settled_view(state, rows);
        scroll(mounted.view, 200);
        mounted.set_name("channel 9");
        expect(mounted.view.scrollTop).toBe(0);
        scroll(mounted.view, 100);
        mounted.set_name("inbox");
        expect(mounted.view.scrollTop).toBe(200);
        mounted.set_name("channel 9");
        expect(mounted.view.scrollTop).toBe(100);
        mounted.unmount();

        expect(open_settled_view(make_app_state(), rows).view.scrollTop).toBe(0);
    });

    it("leaves the focus in a text field or an open dialog", () => {
        const state = make_app_state();
        const first = open_settled_view(state, rows);
        focus("9:lunch");
        first.unmount();

        const compose = document.createElement("textarea");
        const dialog = document.createElement("dialog");
        dialog.open = true;
        dialog.innerHTML = '<button data-name="cancel">Cancel</button>';
        document.body.append(compose, dialog);
        compose.focus();
        const second = open_settled_view(state, rows);
        expect(document.activeElement).toBe(compose);
        // The arrow keys still go on from the row.
        expect(second.tracker.last_row()?.dataset["topic"]).toBe("lunch");
        second.unmount();

        focus("cancel");
        open_settled_view(state, rows);
        expect(focused()).toBe("cancel");
    });

    it("leaves the focus alone on a touch screen", () => {
        const state = make_app_state();
        const first = open_settled_view(state, rows);
        focus("9:lunch");
        first.unmount();
        vi.stubGlobal("matchMedia", () => ({matches: true}));
        open_settled_view(state, rows);
        expect(focused()).toBeUndefined();
    });

    it("remembers the row while the search and filters have the focus", () => {
        const {view, tracker} = open_settled_view(make_app_state(), rows);
        expect(tracker.last_row()).toBeUndefined();
        focus("9:lunch");
        view.querySelector<HTMLElement>(":scope .view-filter")!.focus();
        const row = tracker.last_row();
        expect(row?.dataset["topic"]).toBe("lunch");
        row?.remove();
        expect(tracker.last_row()).toBeUndefined();
    });

    it("starts a search at the top, and goes back after it", () => {
        const mounted = open_settled_view(make_app_state(), rows);
        focus("9:plans");
        scroll(mounted.view, 150);
        mounted.view.querySelector<HTMLElement>(":scope .view-search")!.focus();
        mounted.set_search("pl");
        expect(mounted.view.scrollTop).toBe(0);
        expect(mounted.tracker.last_row()).toBeUndefined();
        scroll(mounted.view, 50);
        mounted.set_search("pla");
        expect(mounted.view.scrollTop).toBe(0);
        mounted.set_search("");
        expect(mounted.view.scrollTop).toBe(150);
        expect(mounted.tracker.last_row()?.dataset["topic"]).toBe("plans");
        // The user is still in the search.
        expect(document.activeElement?.className).toBe("view-search");
    });

    it("forgets a search when the view changes", () => {
        const mounted = open_settled_view(make_app_state(), rows);
        scroll(mounted.view, 150);
        mounted.set_search("pl");
        mounted.set_name("channel 9");
        mounted.set_search("");
        expect(mounted.view.scrollTop).toBe(0);
    });

    it("moves the focus to the middle once its row scrolled away", () => {
        const {view} = open_settled_view(make_app_state(), rows);
        focus("8,11 menu");
        scroll(view, 100);
        vi.advanceTimersToNextFrame();
        expect(focused()).toBe("8,11 menu");
        scroll(view, 300);
        // Once a frame.
        scroll(view, 300);
        vi.advanceTimersToNextFrame();
        // The view shows 300 to 700, so its middle is where the fifth
        // row ends.
        expect(focused()).toBe("9:plans menu");
        scroll(view, 0);
        vi.advanceTimersToNextFrame();
        expect(focused()).toBe("8,11 menu");
    });

    it("leaves the focus outside the view as it scrolls", () => {
        const {view} = open_settled_view(make_app_state(), rows);
        const outside = document.createElement("button");
        document.body.append(outside);
        outside.focus();
        scroll(view, 300);
        vi.advanceTimersToNextFrame();
        expect(document.activeElement).toBe(outside);
    });

    it("keeps nothing of a view that is not drawn", () => {
        const state = make_app_state();
        const first = open_settled_view(state, rows);
        focus("9:lunch");
        scroll(first.view, 100);
        first.unmount();
        let view: HTMLElement | undefined;
        const [search, set_search] = createSignal("");
        const tracker = createRoot((dispose) => {
            disposers.push(dispose);
            return use_view_position({state, name: () => "inbox", search, view: () => view});
        });
        flush();
        view = make_view(rows);
        focus("9:lunch");
        scroll(view, 100);
        set_search("lunch");
        flush();
        expect(tracker.last_row()).toBeUndefined();
        expect(view.scrollTop).toBe(0);
    });

    it("stops watching a view that goes before its events", () => {
        const view = make_view(rows);
        let shown: HTMLElement | undefined = view;
        const tracker = createRoot((dispose) => {
            disposers.push(dispose);
            return use_view_position({
                state: make_app_state(),
                name: () => "inbox",
                search: () => "",
                view: () => shown,
            });
        });
        flush();
        shown = undefined;
        focus("9:lunch");
        scroll(view, 300);
        vi.advanceTimersToNextFrame();
        expect(tracker.last_row()).toBeUndefined();
        expect(focused()).toBe("9:lunch");
    });

    it("stops with the view", () => {
        const {view, unmount} = open_settled_view(make_app_state(), rows);
        focus("8,11");
        scroll(view, 300);
        unmount();
        document.body.append(view);
        focus("8,11");
        vi.advanceTimersToNextFrame();
        expect(focused()).toBe("8,11");
    });
});

describe("use_first_row_focus", () => {
    function open(options: {is_composing?: boolean; view?: HTMLElement} = {}): () => void {
        const {is_composing = false, view} = options;
        return createRoot((dispose) => {
            disposers.push(dispose);
            const [ready, set_ready] = createSignal(false);
            use_first_row_focus({ready, is_composing: () => is_composing, view: () => view});
            return () => {
                set_ready(true);
                flush();
            };
        });
    }

    it("focuses the first row once the view is ready", () => {
        const make_ready = open({view: make_view(rows)});
        flush();
        expect(focused()).toBeUndefined();
        make_ready();
        expect(focused()).toBe("#dms");
    });

    it("does not take the focus from elsewhere, or from a message being written", () => {
        const view = make_view(rows);
        open({view, is_composing: true})();
        expect(focused()).toBeUndefined();
        const outside = document.createElement("button");
        document.body.append(outside);
        outside.focus();
        open({view})();
        expect(document.activeElement).toBe(outside);
    });

    it("leaves a view without rows alone", () => {
        open()();
        open({view: make_view([])})();
        expect(document.activeElement).toBe(document.body);
    });
});

describe("create_kept_value", () => {
    it("keeps a value for each session", () => {
        const search = create_kept_value("");
        const state = make_app_state();
        expect(search.get(state)).toBe("");
        search.set(state, "lunch");
        expect(search.get(state)).toBe("lunch");
        expect(search.get(make_app_state())).toBe("");
    });
});
