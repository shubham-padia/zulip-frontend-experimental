import {createSignal, flush} from "solid-js";
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from "vitest";

import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import type {ComposeRequest} from "../../src/compose/compose_state.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import {LeftSidebar} from "../../src/left_sidebar/left_sidebar.tsx";
import {SHOWS_MORE_VIEWS_KEY} from "../../src/left_sidebar/views_section.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import type {AppState, WebChannelDefaultView} from "../../src/state/types.ts";
import {add_unread, count_unread_topics, remove_unread} from "../../src/state/unread.ts";
import {set_user_status} from "../../src/state/user_status.ts";
import {save} from "../../src/storage/local_storage.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {text_with_emoji} from "../fixtures/emoji_text.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_folder} from "../fixtures/example_channel_folder.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";
import {hover_tooltip} from "../fixtures/hover.ts";
import {mark_keyboard_used} from "../fixtures/keyboard.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let dispose: (() => void) | undefined;

beforeAll(() => {
    // jsdom does not lay out, so it has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
});

// Most tests look at every view.
beforeEach(() => {
    save(SHOWS_MORE_VIEWS_KEY, true);
});

afterEach(() => {
    close_popover();
    dispose?.();
    dispose = undefined;
    localStorage.clear();
    window.history.replaceState(null, "");
});

function unread(...message_ids: number[]): Record<number, true> {
    return Object.fromEntries(message_ids.map((message_id) => [message_id, true]));
}

function make_state(): AppState {
    return make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark", color: "#76ce90"}),
            10: make_channel({stream_id: 10, name: "Verona", color: "#c2726a", is_muted: true}),
            11: make_channel({stream_id: 11, name: "core team", invite_only: true}),
            12: make_channel({stream_id: 12, name: "announce", is_web_public: true}),
            13: make_channel({stream_id: 13, name: "Scotland", pin_to_top: true}),
        },
        topics: {
            9: [
                {topic: "lunch", max_message_id: 30},
                {topic: "✔ plans", max_message_id: 20},
                {topic: "", max_message_id: 10},
            ],
            10: [{topic: "plays", max_message_id: 40}],
        },
        unread_message_ids: unread(1, 2, 3, 4, 5),
        unread_channel_messages: {
            1: {stream_id: 9, topic: "lunch"},
            2: {stream_id: 9, topic: "lunch"},
            3: {stream_id: 10, topic: "plays"},
            4: {stream_id: 11, topic: "secrets"},
        },
        unread_direct_messages: {5: "8"},
        recent_dm_conversations: {"8": 5, "8,12": 4},
    });
}

function render_sidebar(
    narrow: Narrow | undefined,
    state: AppState = make_state(),
    hash = "",
): {
    container: HTMLElement;
    state: AppState;
    set_state: (update: (draft: AppState) => void) => void;
    set_narrow: (narrow: Narrow | undefined, hash?: string, history_state?: unknown) => void;
} {
    const [current_narrow, set_current_narrow] = createSignal(narrow);
    const [current_hash, set_current_hash] = createSignal(hash);
    const app = render_with_app(
        () => <LeftSidebar narrow={current_narrow()} hash={current_hash()} />,
        {state},
    );
    dispose = app.dispose;
    return {
        container: app.container,
        state: app.state,
        set_state: app.update,
        set_narrow(new_narrow, new_hash = "", history_state = null) {
            // Another view has its own history entry, with nothing in
            // its state unless the user goes back to it.
            window.history.pushState(history_state, "");
            set_current_narrow(new_narrow);
            set_current_hash(new_hash);
            flush();
        },
    };
}

function channel_rows(container: HTMLElement): HTMLAnchorElement[] {
    return [...container.querySelectorAll<HTMLAnchorElement>(".channel-row")];
}

function row_text(row: Element): {name: string; count: string} {
    return {
        name: row.querySelector(".row-name, .topic-name")?.textContent ?? "",
        count: row.querySelector(".unread-count")?.textContent ?? "",
    };
}

function view_rows(container: HTMLElement): HTMLAnchorElement[] {
    return [...container.querySelectorAll<HTMLAnchorElement>(".view-row")];
}

function view_row(container: HTMLElement, name: string): HTMLAnchorElement {
    const row = view_rows(container).find((view) => row_text(view).name === name);
    expect(row).toBeDefined();
    return row!;
}

function section_toggle(container: HTMLElement, title: string): HTMLButtonElement {
    const toggle = [
        ...container.querySelectorAll<HTMLButtonElement>(".left-sidebar-section-toggle"),
    ].find((button) => button.querySelector(".left-sidebar-title")?.textContent === title);
    expect(toggle).toBeDefined();
    return toggle!;
}

function hidden_channels_toggle(container: HTMLElement): HTMLButtonElement | null {
    return container.querySelector(".left-sidebar-hidden-channels-toggle");
}

function filter(container: HTMLElement, text: string): HTMLInputElement {
    const input = container.querySelector<HTMLInputElement>(".left-sidebar-filter-input")!;
    input.value = text;
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
    return input;
}

it("lists the views in Zulip's order, with their links and counts", () => {
    const state = make_state();
    state.unread_mention_count = 2;
    state.starred_message_count = 7;
    const {container} = render_sidebar({kind: "combined_feed"}, state);
    expect(view_rows(container).map((row) => [row_text(row), row.getAttribute("href")])).toEqual([
        // The home view shows the unreads outside muted channels.
        [{name: "Inbox", count: "4"}, "#inbox"],
        [{name: "Recent conversations", count: ""}, "#recent"],
        [{name: "Combined feed", count: ""}, "#feed"],
        [{name: "Mentions", count: "2"}, "#narrow/is/mentioned"],
        [{name: "Reactions", count: ""}, "#narrow/has/reaction/sender/me"],
        [{name: "Starred messages", count: "7"}, "#narrow/is/starred"],
        [{name: "Drafts", count: ""}, "#drafts"],
    ]);
    expect(
        view_rows(container).map((row) =>
            [...row.querySelector(".view-icon")!.classList].find((name) =>
                name.startsWith("zulip-icon-"),
            ),
        ),
    ).toEqual([
        "zulip-icon-inbox",
        "zulip-icon-recent",
        "zulip-icon-all-messages",
        "zulip-icon-at-sign",
        "zulip-icon-smile-bigger",
        "zulip-icon-star",
        "zulip-icon-edit",
    ]);
    // The icon is the red "@" of the unread mentions beside it.
    expect(
        [...container.querySelectorAll(".unread-mentions-icon")].map((icon) =>
            icon.closest(".view-item")!.getAttribute("data-view"),
        ),
    ).toEqual(["mentions"]);
    // Starred messages and drafts are not unread, and read quieter.
    expect(
        view_row(container, "Starred messages")
            .querySelector(".unread-count")
            ?.classList.contains("unread-count-quiet"),
    ).toBe(true);
    expect(
        view_row(container, "Mentions")
            .querySelector(".unread-count")
            ?.classList.contains("unread-count-quiet"),
    ).toBe(false);
});

it("puts the unread count on the user's home view", () => {
    const state = make_state();
    state.user_settings.web_home_view = "recent_topics";
    const {container, set_state} = render_sidebar({kind: "combined_feed"}, state);
    expect(row_text(view_row(container, "Recent conversations")).count).toBe("4");
    expect(row_text(view_row(container, "Inbox")).count).toBe("");
    set_state((draft) => {
        draft.user_settings.web_home_view = "all_messages";
    });
    expect(row_text(view_row(container, "Combined feed")).count).toBe("4");
});

it("lists the user's home view first, live", () => {
    const state = make_state();
    state.user_settings.web_home_view = "all_messages";
    const {container, set_state} = render_sidebar({kind: "combined_feed"}, state);
    const names = (): string[] =>
        [...container.querySelectorAll(":scope .view-item .row-name")]
            .slice(0, 4)
            .map((name) => name.textContent);
    expect(names()).toEqual(["Combined feed", "Inbox", "Recent conversations", "Mentions"]);
    set_state((draft) => {
        draft.user_settings.web_home_view = "recent_topics";
    });
    expect(names()).toEqual(["Recent conversations", "Inbox", "Combined feed", "Mentions"]);
});

it("hides the home view's unread count if the user hid it, live", () => {
    const state = make_state();
    const {container, set_state} = render_sidebar(undefined, state);
    expect(row_text(view_row(container, "Inbox")).count).toBe("4");
    set_state((draft) => {
        draft.user_settings.web_left_sidebar_unreads_count_summary = false;
    });
    expect(row_text(view_row(container, "Inbox")).count).toBe("");
});

it("has a menu on the views that have one in Zulip", () => {
    const old_server = make_state();
    old_server.realm.zulip_feature_level = 389;
    const {container, state} = render_sidebar(undefined, old_server);
    const menus = (): (string | null)[] =>
        [...container.querySelectorAll(":scope .view-item .sidebar-popover-trigger")].map(
            (button) => button.getAttribute("aria-label"),
        );
    expect(menus()).toEqual([
        "Inbox options",
        "Recent conversations options",
        "Combined feed options",
        "Starred messages options",
    ]);
    compose_drafts(state).add({
        kind: "channel",
        channel_id: 9,
        topic: "lunch",
        content: "Pizza?",
        updated_at: 1000,
        is_sending_saving: false,
    });
    flush();
    expect(menus().at(-1)).toBe("Drafts options");
});

it("has a menu on every view with navigation views", () => {
    const {container} = render_sidebar(undefined);
    expect(
        [...container.querySelectorAll(":scope .view-item .sidebar-popover-trigger")].map(
            (button) => button.getAttribute("aria-label"),
        ),
    ).toEqual([
        "Inbox options",
        "Recent conversations options",
        "Combined feed options",
        "Mentions options",
        "Reactions options",
        "Starred messages options",
        "Drafts options",
    ]);
});

function unpin(draft: AppState, fragment: string): void {
    draft.navigation_views[fragment] = {fragment, is_pinned: false};
}

it("moves unpinned views to More views, live", () => {
    const {container, set_state} = render_sidebar(undefined);
    const names = (): string[] => view_rows(container).map((row) => row_text(row).name);
    expect(container.querySelector(".more-views-row")).toBeNull();
    set_state((draft) => {
        unpin(draft, "narrow/is/mentioned");
        unpin(draft, "drafts");
    });
    expect(names()).toEqual([
        "Inbox",
        "Recent conversations",
        "Combined feed",
        "Reactions",
        "Starred messages",
        "Other views",
    ]);
    set_state((draft) => {
        Reflect.deleteProperty(draft.navigation_views, "narrow/is/mentioned");
        draft.navigation_views["drafts"] = {fragment: "drafts", is_pinned: true};
    });
    expect(names()).toContain("Mentions");
    expect(names()).toContain("Drafts");
    expect(container.querySelector(".more-views-row")).toBeNull();
});

it("shows an unpinned view while it is open, and in a search", () => {
    const state = make_state();
    unpin(state, "narrow/is/starred");
    const {container, set_narrow} = render_sidebar(undefined, state);
    const names = (): string[] => view_rows(container).map((row) => row_text(row).name);
    expect(names()).not.toContain("Starred messages");
    set_narrow({kind: "starred"});
    expect(names()).toContain("Starred messages");
    set_narrow(undefined);
    filter(container, "star");
    expect(names()).toEqual(["Starred messages"]);
});

it("lists the scheduled messages while there are some", () => {
    const {container, set_state} = render_sidebar(undefined, make_state(), "#scheduled");
    const names = (): string[] => view_rows(container).map((row) => row_text(row).name);
    expect(names()).not.toContain("Scheduled messages");
    set_state((draft) => {
        draft.scheduled_messages = {
            3: {
                scheduled_message_id: 3,
                type: "stream",
                stream_id: 9,
                topic: "lunch",
                content: "Soon",
                rendered_content: "<p>Soon</p>",
                scheduled_delivery_timestamp: 1_764_600_000,
                failed: false,
            },
        };
    });
    const row = view_row(container, "Scheduled messages");
    expect(row.getAttribute("href")).toBe("#scheduled");
    expect(row.getAttribute("aria-current")).toBe("page");
    expect(row_text(row).count).toBe("1");
});

it("shows the main views' icons while the views are collapsed", () => {
    const {container, set_state, set_narrow} = render_sidebar(undefined);
    const icons = (): (string | null)[] =>
        [...container.querySelectorAll(".condensed-view")].map((icon) =>
            icon.getAttribute("aria-label"),
        );
    expect(icons()).toEqual([]);
    section_toggle(container, "Views").click();
    flush();
    expect(icons()).toEqual([
        "Inbox",
        "Recent conversations",
        "Combined feed",
        "Mentions",
        "Starred messages",
    ]);
    expect(container.querySelector(".condensed-views-menu-button")).not.toBeNull();
    const shown_rows = (): string[] =>
        view_rows(container)
            .filter((row) => row.closest("[hidden]") === null)
            .map((row) => row_text(row).name);
    expect(shown_rows()).toEqual([]);
    set_state((draft) => {
        unpin(draft, "inbox");
    });
    expect(icons()).toEqual([
        "Recent conversations",
        "Combined feed",
        "Mentions",
        "Starred messages",
        "Reactions",
    ]);
    // As in Zulip, the current view's row stays.
    set_narrow({kind: "mentions"});
    expect(shown_rows()).toEqual(["Mentions"]);
});

describe("the less used views", () => {
    const shown_names = (container: HTMLElement): string[] =>
        view_rows(container).map((row) => row_text(row).name);
    const fold_toggle = (container: HTMLElement): HTMLElement | null =>
        container.querySelector(".views-fold-toggle");
    const leading_names = ["Inbox", "Recent conversations", "Combined feed", "Mentions"];
    const less_used_names = ["Reactions", "Starred messages", "Drafts"];

    beforeEach(() => {
        localStorage.removeItem(SHOWS_MORE_VIEWS_KEY);
    });

    it("wait behind a row, which stays open across reloads", () => {
        const {container} = render_sidebar(undefined);
        expect(shown_names(container)).toEqual(leading_names);
        expect(fold_toggle(container)!.textContent).toBe("More views");
        expect(fold_toggle(container)!.getAttribute("aria-expanded")).toBe("false");
        fold_toggle(container)!.click();
        flush();
        expect(shown_names(container)).toEqual([...leading_names, ...less_used_names]);
        expect(fold_toggle(container)!.textContent).toBe("Fewer views");

        dispose?.();
        const reloaded = render_sidebar(undefined).container;
        expect(shown_names(reloaded)).toEqual([...leading_names, ...less_used_names]);
        fold_toggle(reloaded)!.click();
        flush();
        expect(shown_names(reloaded)).toEqual(leading_names);
    });

    it("take the focus when the keyboard shows them", () => {
        const {container} = render_sidebar({kind: "my_reactions"});
        const focused_name = (): string | undefined =>
            document.activeElement?.querySelector(":scope .row-name")?.textContent;
        const press = (init: MouseEventInit): void => {
            const toggle = fold_toggle(container)!;
            toggle.focus();
            toggle.dispatchEvent(new MouseEvent("click", {bubbles: true, ...init}));
            flush();
        };
        // Reactions, the current view, showed all along.
        press({detail: 0});
        expect(focused_name()).toBe("Starred messages");
        press({detail: 0});
        expect(focused_name()).toBe("More views");
        press({detail: 1});
        expect(focused_name()).toBe("Fewer views");
    });

    it("show while they are open, and in a search", () => {
        const {container, set_narrow} = render_sidebar({kind: "starred"});
        expect(shown_names(container)).toEqual([...leading_names, "Starred messages"]);
        set_narrow(undefined);
        expect(shown_names(container)).toEqual(leading_names);
        filter(container, "draft");
        expect(shown_names(container)).toEqual(["Drafts"]);
        expect(fold_toggle(container)).toBeNull();
    });

    it("need no row to show a single one", () => {
        const {container, set_state} = render_sidebar(undefined);
        set_state((draft) => {
            unpin(draft, "drafts");
        });
        // The unpinned views come with the others.
        expect(shown_names(container)).not.toContain("Other views");
        set_state((draft) => {
            unpin(draft, "narrow/is/starred");
        });
        expect(fold_toggle(container)).toBeNull();
        expect(shown_names(container)).toEqual([...leading_names, "Reactions", "Other views"]);
    });

    it("have the button that collapses the section beside their row", () => {
        const {container} = render_sidebar(undefined);
        const button = container.querySelector<HTMLElement>(".views-collapse-button")!;
        expect(button.getAttribute("aria-label")).toBe("Collapse views");
        button.click();
        flush();
        const heading = section_toggle(container, "Views");
        expect(heading.getAttribute("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(heading);
    });
});

it("hides the starred count unless the user shows it", () => {
    const state = make_state();
    state.starred_message_count = 7;
    state.user_settings.starred_message_counts = false;
    const {container} = render_sidebar(undefined, state);
    expect(row_text(view_row(container, "Starred messages")).count).toBe("");
});

it("counts the drafts live", () => {
    const {container, state} = render_sidebar(undefined);
    compose_drafts(state).add({
        kind: "channel",
        channel_id: 9,
        topic: "lunch",
        content: "Pizza?",
        updated_at: 1000,
        is_sending_saving: false,
    });
    flush();
    expect(row_text(view_row(container, "Drafts")).count).toBe("1");
});

it("highlights the current view", () => {
    const {container, set_narrow} = render_sidebar({kind: "combined_feed"});
    const current = (): string[] =>
        [...container.querySelectorAll("[aria-current='page']")].map((row) => row_text(row).name);
    expect(current()).toEqual(["Combined feed"]);
    expect(
        view_row(container, "Combined feed")
            .closest(".left-sidebar-item")
            ?.classList.contains("is-active"),
    ).toBe(true);
    for (const [narrow, name] of [
        [{kind: "mentions"}, "Mentions"],
        [{kind: "starred"}, "Starred messages"],
        [{kind: "my_reactions"}, "Reactions"],
    ] as const) {
        set_narrow(narrow);
        expect(current()).toEqual([name]);
    }
    for (const [hash, name] of [
        ["#inbox", "Inbox"],
        ["#recent", "Recent conversations"],
        ["#recent_topics", "Recent conversations"],
        ["#drafts", "Drafts"],
    ] as const) {
        set_narrow(undefined, hash);
        expect(current()).toEqual([name]);
    }
    set_narrow(undefined, "#settings");
    expect(current()).toEqual([]);

    // A view stays marked while the user searches in it.
    for (const [term, name] of [
        [{operator: "is", operand: "starred", negated: false}, "Starred messages"],
        [{operator: "is", operand: "mentioned", negated: false}, "Mentions"],
        [{operator: "in", operand: "home", negated: false}, "Combined feed"],
    ] as const) {
        set_narrow({
            kind: "filter",
            terms: [term, {operator: "search", operand: "pizza", negated: false}],
        });
        expect(current()).toEqual([name]);
    }
    set_narrow({
        kind: "filter",
        terms: [{operator: "is", operand: "starred", negated: true}],
    });
    expect(current()).toEqual([]);
});

it("shows the reminders' count, while there are reminders", () => {
    const {container, set_state} = render_sidebar(undefined, make_state(), "#reminders");
    const names = (): string[] => view_rows(container).map((row) => row_text(row).name);
    expect(names()).not.toContain("Reminders");
    const reminder = {
        content: "",
        rendered_content: "",
        scheduled_delivery_timestamp: 1_764_600_000,
        failed: false,
        reminder_target_message_id: 42,
    };
    set_state((draft) => {
        draft.reminders = {
            17: {...reminder, reminder_id: 17},
            18: {...reminder, reminder_id: 18},
        };
    });
    expect(names().at(-1)).toBe("Reminders");
    const row = view_row(container, "Reminders");
    expect(row.getAttribute("href")).toBe("#reminders");
    expect(row.getAttribute("aria-current")).toBe("page");
    expect(row_text(row).count).toBe("2");
    set_state((draft) => {
        draft.reminders = {};
    });
    expect(names()).not.toContain("Reminders");
});

it("lists direct message conversations with presence and unread counts", () => {
    const {container, set_state} = render_sidebar({kind: "dm", user_ids: [8]});
    const rows = [...container.querySelectorAll<HTMLAnchorElement>(".dm-row")];
    expect(rows.map((row) => [row_text(row), row.getAttribute("href")])).toEqual([
        [{name: "King Hamlet", count: "1"}, "#narrow/dm/8-King-Hamlet"],
        [{name: "King Hamlet, Othello, the Moor of Venice", count: ""}, "#narrow/dm/8,12-group"],
    ]);
    expect(rows[0]?.getAttribute("aria-current")).toBe("page");
    expect(rows[0]?.querySelector(".presence-dot-offline")).not.toBeNull();
    expect(rows.map((row) => row.querySelectorAll(".conversation-picture").length)).toEqual([1, 2]);
    expect(section_toggle(container, "Direct messages")).toBeDefined();
    // A user who is deactivated has an icon in place of the dot.
    set_state((draft) => {
        draft.users[8]!.is_active = false;
    });
    const icon = container.querySelector(":scope .dm-row .dm-icon")!;
    expect(icon.querySelector(".zulip-icon-deactivated-circle")).not.toBeNull();
    expect(icon.querySelector(".presence-dot-deactivated")).not.toBeNull();
});

it("highlights the conversation that a search looks in", () => {
    const {container} = render_sidebar({
        kind: "filter",
        terms: [
            {operator: "dm", operand: [8, 12], negated: false},
            {operator: "search", operand: "soup", negated: false},
        ],
    });
    const current = container.querySelector(".dm-row[aria-current='page']");
    expect(current?.getAttribute("href")).toBe("#narrow/dm/8,12-group");
});

it("shows the web app's tooltip on direct message rows", () => {
    const state = make_state();
    state.user_status_texts[8] = "Out sick";
    const {container} = render_sidebar(undefined, state);
    const tooltip_text = (row: Element): string | undefined => {
        row.dispatchEvent(new PointerEvent("pointerenter", {pointerType: "mouse"}));
        flush();
        const tooltip = document.querySelector("[role='tooltip']");
        const lines =
            tooltip === null
                ? undefined
                : [...tooltip.querySelectorAll(":scope .user-tooltip > div")]
                      .map((line) => line.textContent)
                      .join(" | ");
        row.dispatchEvent(new PointerEvent("pointerleave", {pointerType: "mouse"}));
        flush();
        return lines;
    };
    const [hamlet, group] = container.querySelectorAll(".dm-row");
    expect(tooltip_text(hamlet!)).toBe("King Hamlet | Out sick | Not active in the last year");
    expect(tooltip_text(group!)).toBe("King Hamlet and Othello, the Moor of Venice");
    expect(document.querySelector("[role='tooltip']")).toBeNull();
});

it("says in a tooltip what a click on a section's heading does", () => {
    vi.useFakeTimers();
    try {
        const {container} = render_sidebar(undefined);
        const direct_messages = section_toggle(container, "Direct messages");
        expect(hover_tooltip(direct_messages, 1400)).toBeUndefined();
        expect(hover_tooltip(direct_messages, 1500)).toBe("Collapse direct messages");
        direct_messages.click();
        flush();
        expect(hover_tooltip(direct_messages, 1500)).toBe("Expand direct messages");
        expect(hover_tooltip(section_toggle(container, "Views"), 1500)).toBe("Collapse views");
    } finally {
        vi.useRealTimers();
    }
});

it("shows a section's title that is cut off in a tooltip", () => {
    vi.useFakeTimers();
    try {
        const {container} = render_sidebar(undefined);
        const title = section_toggle(container, "Direct messages").querySelector(
            ".left-sidebar-title",
        )!;
        expect(hover_tooltip(title, 750)).toBeUndefined();
        vi.spyOn(title, "scrollWidth", "get").mockReturnValue(300);
        expect(hover_tooltip(title, 750)).toBe("Direct messages");
    } finally {
        vi.useRealTimers();
    }
});

it("labels bots and guests in the direct message list", () => {
    const state = make_state();
    state.users[8]!.is_bot = true;
    const {container, set_state} = render_sidebar(undefined, state);
    const labels = (): string[] =>
        [...container.querySelectorAll(":scope .dm-row .person-label")].map(
            (label) => label.textContent,
        );
    expect(labels()).toEqual(["Bot"]);
    set_state((draft) => {
        draft.users[8]!.is_bot = false;
        draft.users[8]!.is_guest = true;
    });
    expect(labels()).toEqual(["Guest"]);
});

it("shows the status emoji of direct message partners, live", () => {
    const {container, set_state} = render_sidebar(undefined);
    expect(container.querySelector(".dm-status-emoji")).toBeNull();
    set_state((draft) => {
        set_user_status(draft, 8, {
            emoji_name: "smile",
            emoji_code: "1f642",
            reaction_type: "unicode_emoji",
        });
    });
    const emoji = container.querySelectorAll(".dm-status-emoji");
    // Not in the group conversation.
    expect(emoji).toHaveLength(1);
    expect(emoji[0]?.closest(".dm-row")?.getAttribute("href")).toBe("#narrow/dm/8-King-Hamlet");
    expect(text_with_emoji(emoji[0]!)).toBe("🙂");
    expect(emoji[0]?.closest("[data-tooltip-emoji]")?.getAttribute("data-tooltip")).toBe(":smile:");
    set_state((draft) => {
        set_user_status(draft, 8, {emoji_name: ""});
    });
    expect(container.querySelector(".dm-status-emoji")).toBeNull();
});

function state_with_many_dms(): AppState {
    const state = make_state();
    for (let user_id = 20; user_id < 30; user_id += 1) {
        state.users[user_id] = {...state.users[8]!, user_id, full_name: `User ${user_id}`};
        state.recent_dm_conversations[String(user_id)] = 100 - user_id;
    }
    return state;
}

function dm_names(container: HTMLElement): string[] {
    return [...container.querySelectorAll(":scope .left-sidebar-zoomed .dm-row")].map(
        (row) => row_text(row).name,
    );
}

function dm_filter_key(input: HTMLInputElement, key: string): void {
    input.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}));
    flush();
}

it("zooms into all conversations, and back out", () => {
    const {container} = render_sidebar(undefined, state_with_many_dms());
    // The eight newest, and the older one with unread messages.
    expect(container.querySelectorAll(".dm-row")).toHaveLength(9);
    const more = container.querySelector<HTMLButtonElement>(".left-sidebar-more-dms")!;
    expect(more.textContent).toBe("More conversations");
    more.click();
    flush();
    // The rest of the sidebar steps aside for the conversations.
    expect(container.querySelector<HTMLElement>(".left-sidebar-top")?.hidden).toBe(true);
    expect(container.querySelector<HTMLElement>(".left-sidebar-scroll")?.hidden).toBe(true);
    expect(container.querySelector(".left-sidebar-zoomed-title")?.textContent).toBe(
        "All direct messages",
    );
    expect(dm_names(container)).toHaveLength(12);
    const dm_filter = container.querySelector<HTMLInputElement>(".left-sidebar-dm-filter-input");
    expect(document.activeElement).toBe(dm_filter);
    container.querySelector<HTMLButtonElement>(".left-sidebar-zoom-back")!.click();
    flush();
    expect(container.querySelector(".left-sidebar-zoomed")).toBeNull();
    expect(container.querySelector<HTMLElement>(".left-sidebar-scroll")?.hidden).toBe(false);
    expect(container.querySelectorAll(".dm-row")).toHaveLength(9);
    expect(document.activeElement).toBe(container.querySelector(".left-sidebar-more-dms"));
});

it("goes back up to the direct messages, rather than hiding them", () => {
    const {container, set_narrow} = render_sidebar(undefined, state_with_many_dms());
    const scroller = container.querySelector<HTMLElement>(".left-sidebar-scroll")!;
    const heading = container.querySelector<HTMLElement>(
        ":scope .dm-section .left-sidebar-section-toggle",
    )!;
    scroller.scrollTop = 300;
    heading.click();
    flush();
    expect(heading.ariaExpanded).toBe("true");
    expect(scroller.scrollTop).toBe(0);
    heading.click();
    flush();
    expect(heading.ariaExpanded).toBe("false");

    // The feed of all direct messages shows them again.
    scroller.scrollTop = 300;
    set_narrow({
        kind: "filter",
        terms: [{operator: "is", operand: "dm", negated: false}],
    });
    expect(heading.ariaExpanded).toBe("true");
    expect(scroller.scrollTop).toBe(0);
});

it("shows the views without a tab in a row above a phone's channels", () => {
    const state = make_state();
    state.scheduled_messages = {};
    const app = render_with_app(
        () => <LeftSidebar narrow={undefined} hash="#drafts" is_phone_screen />,
        {state},
    );
    dispose = app.dispose;
    const {container} = app;
    const views = (): string[] =>
        [...container.querySelectorAll(".phone-view")].map((view) => view.textContent);
    expect(views()).toEqual(["Combined feed", "Reactions", "Starred messages", "Drafts"]);
    expect(container.querySelector(".phone-view[aria-current]")).toBeNull();
    expect(container.querySelector(".views-section")).toBeNull();
    expect(container.querySelector(".dm-section")).toBeNull();
    expect(container.querySelector(".left-sidebar-add-channels-button")).toBeNull();

    app.update((draft) => {
        draft.navigation_views["narrow/has/reaction/sender/me"] = {
            fragment: "narrow/has/reaction/sender/me",
            is_pinned: false,
            name: null,
        };
        draft.starred_message_count = 12;
    });
    expect(views()).toEqual(["Combined feed", "Starred messages12", "Drafts", "Reactions"]);

    const filter = container.querySelector<HTMLInputElement>(".left-sidebar-filter-input")!;
    expect(filter.placeholder).toBe("Filter channels");
    filter.value = "draft";
    filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
    expect(views()).toEqual(["Drafts"]);
});

it("marks the muted channels of a phone with an icon", () => {
    const app = render_with_app(
        () => <LeftSidebar narrow={undefined} hash="#inbox" is_phone_screen />,
        {state: make_state()},
    );
    dispose = app.dispose;
    app.container.querySelector<HTMLButtonElement>(".left-sidebar-hidden-channels-toggle")!.click();
    flush();
    expect(
        [...app.container.querySelectorAll(".channel-row:has(.channel-muted-icon)")].map(
            (row) => row_text(row).name,
        ),
    ).toEqual(["Verona"]);
});

it("marks the headings that stay at the top while scrolling", () => {
    const {container} = render_sidebar(undefined, state_with_many_dms());
    const scroller = container.querySelector<HTMLElement>(".left-sidebar-scroll")!;
    const heading = container.querySelector<HTMLElement>(
        ":scope .dm-section > .left-sidebar-section-header",
    )!;
    const rows = heading.nextElementSibling!;
    const row_bottom = vi
        .spyOn(rows, "getBoundingClientRect")
        .mockReturnValue(new DOMRect(0, 0, 200, 90));
    vi.spyOn(heading, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 30));
    const scroll = (top: number): void => {
        scroller.scrollTop = top;
        scroller.dispatchEvent(new Event("scroll"));
    };
    scroll(10);
    expect(scroller.hasAttribute("data-scrolled")).toBe(true);
    expect(heading.hasAttribute("data-stuck")).toBe(true);
    expect(heading.hasAttribute("data-past-rows")).toBe(false);
    row_bottom.mockReturnValue(new DOMRect(0, -100, 200, 90));
    scroll(300);
    expect(heading.hasAttribute("data-past-rows")).toBe(true);
    scroll(0);
    expect(scroller.hasAttribute("data-scrolled")).toBe(false);
    expect(heading.hasAttribute("data-stuck")).toBe(false);
});

it("filters the zoomed conversations and opens one from the keyboard", () => {
    Element.prototype.scrollIntoView = vi.fn();
    const {container, set_state} = render_sidebar(undefined, state_with_many_dms());
    container.querySelector<HTMLButtonElement>(".left-sidebar-more-dms")!.click();
    flush();
    const input = container.querySelector<HTMLInputElement>(".left-sidebar-dm-filter-input")!;
    const highlighted = (): string[] =>
        [...container.querySelectorAll(":scope .left-sidebar-zoomed .is-highlighted")].map(
            (row) => row_text(row).name,
        );
    // The cursor shows once the user types or moves it.
    expect(highlighted()).toEqual([]);
    input.value = "user 2";
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
    expect(dm_names(container)).toHaveLength(10);
    expect(highlighted()).toEqual(["User 20"]);
    dm_filter_key(input, "ArrowUp");
    expect(highlighted()).toEqual(["User 20"]);
    dm_filter_key(input, "ArrowDown");
    dm_filter_key(input, "ArrowDown");
    expect(highlighted()).toEqual(["User 22"]);
    // A conversation that leaves the list gives the cursor to the first.
    set_state((draft) => {
        draft.muted_users[22] = 1_764_000_000;
    });
    expect(highlighted()).toEqual(["User 20"]);
    dm_filter_key(input, "ArrowDown");
    dm_filter_key(input, "Enter");
    expect(window.location.hash).toBe("#narrow/dm/21-User-21");
    window.location.hash = "";
    input.value = "no one";
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
    dm_filter_key(input, "ArrowDown");
    dm_filter_key(input, "Enter");
    expect(highlighted()).toEqual([]);
    expect(window.location.hash).toBe("");
    // As in Zulip, Esc clears the filter, and the list stays zoomed.
    dm_filter_key(input, "Escape");
    expect(input.value).toBe("");
    expect(dm_names(container)).toHaveLength(11);
});

it("moves the focus from the zoomed conversations' filter to them", () => {
    Element.prototype.scrollIntoView = vi.fn();
    const {container} = render_sidebar(undefined, state_with_many_dms());
    container.querySelector<HTMLButtonElement>(".left-sidebar-more-dms")!.click();
    flush();
    const input = container.querySelector<HTMLInputElement>(".left-sidebar-dm-filter-input")!;
    const rows = [
        ...container.querySelectorAll<HTMLElement>(":scope .left-sidebar-zoomed .dm-row"),
    ];
    dm_filter_key(input, "ArrowDown");
    dm_filter_key(input, "ArrowDown");
    dm_filter_key(input, "Tab");
    expect(document.activeElement).toBe(rows[1]);
    rows[1]!.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
    expect(document.activeElement).toBe(rows[2]);
});

it("shows the direct messages heading without conversations, unless filtering", () => {
    const state = make_state();
    state.recent_dm_conversations = {};
    const {container} = render_sidebar(undefined, state);
    const titles = (): string[] =>
        [...container.querySelectorAll(".left-sidebar-title")].map((title) => title.textContent);
    expect(container.querySelector(".dm-row")).toBeNull();
    expect(titles()).toEqual(["Views", "Direct messages", "Pinned channels", "Other"]);
    filter(container, "den");
    expect(titles()).toEqual(["Channels"]);
});

it("marks the conversation with oneself and unread mentions", () => {
    const state = make_state();
    state.recent_dm_conversations["11"] = 6;
    state.unread_mention_ids = unread(5);
    const {container, set_state} = render_sidebar(undefined, state);
    const rows = [...container.querySelectorAll<HTMLAnchorElement>(".dm-row")];
    expect(rows[0]?.querySelector(".row-name")?.textContent).toBe("Iago (you)");
    expect(rows[1]?.querySelector(".unread-mention-marker")?.textContent).toBe("@");
    set_state((draft) => {
        remove_unread(draft, 5);
    });
    expect(container.querySelector(".unread-mention-marker")).toBeNull();
});

it("links to the direct message feed and starts a new direct message", () => {
    const {container, state, set_narrow} = render_sidebar({kind: "dm", user_ids: [8]});
    const feed = container.querySelector<HTMLAnchorElement>(".dm-section-action[href]")!;
    expect(feed.getAttribute("href")).toBe("#narrow/is/dm");
    expect(feed.getAttribute("aria-label")).toBe("Direct message feed");
    expect(feed.getAttribute("aria-current")).toBeNull();
    set_narrow({kind: "filter", terms: [{operator: "is", operand: "dm", negated: false}]});
    expect(feed.getAttribute("aria-current")).toBe("page");

    const requests: unknown[] = [];
    compose_controller(state).handle_requests((request) => {
        requests.push(request);
    });
    container.querySelector<HTMLButtonElement>(".dm-section-new-dm")!.click();
    expect(requests).toEqual([
        {
            kind: "start",
            options: {
                message_type: "dm",
                trigger: "new_direct_message",
                keep_composebox_empty: true,
            },
        },
    ]);
});

it("starts a new direct message in place in a view with a compose box", () => {
    window.location.hash = "#inbox";
    const {container, state} = render_sidebar(undefined, make_state(), "#inbox");
    const requests: unknown[] = [];
    compose_controller(state).handle_requests((request) => {
        requests.push(request);
    });
    container.querySelector<HTMLButtonElement>(".dm-section-new-dm")!.click();
    expect(window.location.hash).toBe("#inbox");
    expect(requests).toHaveLength(1);
    window.location.hash = "";
});

it("starts a new direct message from a view without a compose box in the feed", async () => {
    window.location.hash = "#scheduled";
    const {container, state} = render_sidebar(undefined, make_state(), "#scheduled");
    container.querySelector<HTMLButtonElement>(".dm-section-new-dm")!.click();
    expect(window.location.hash).toBe("#narrow/is/dm");
    const requests: unknown[] = [];
    compose_controller(state).handle_requests((request) => {
        requests.push(request);
    });
    await Promise.resolve();
    expect(requests).toHaveLength(1);
    window.location.hash = "";
});

it("starts a new topic in a channel from its row", () => {
    const initial = make_state();
    initial.channels[11]!.topics_policy = "empty_topic_only";
    const {container, state, set_state} = render_sidebar({kind: "channel", channel_id: 9}, initial);
    const button = (channel_id: number): HTMLButtonElement => {
        const row = container.querySelector(
            `:scope .channel-row[href^="#narrow/channel/${CSS.escape(String(channel_id))}-"]`,
        );
        return row!.parentElement!.querySelector<HTMLButtonElement>(".channel-new-topic-button")!;
    };
    expect(button(9).getAttribute("aria-label")).toBe("Start a new topic");
    expect(button(9).dataset["tooltip"]).toBe("Start a new topic");
    expect(button(11).getAttribute("aria-label")).toBe("New message");
    // Nor can the user start a topic without permission.
    set_state((draft) => {
        draft.channels[9]!.can_create_topic_group = {direct_members: [], direct_subgroups: []};
    });
    expect(button(9).getAttribute("aria-label")).toBe("New message");

    const requests: unknown[] = [];
    compose_controller(state).handle_requests((request) => {
        requests.push(request);
    });
    button(11).click();
    expect(requests).toEqual([
        {
            kind: "start",
            options: {
                message_type: "channel",
                trigger: "new_topic_button",
                channel_id: 11,
                topic: "",
                keep_composebox_empty: true,
            },
        },
    ]);
});

it("starts a new topic in place in a view with a compose box", () => {
    window.location.hash = "#inbox";
    const {container, state} = render_sidebar(undefined, make_state(), "#inbox");
    const requests: unknown[] = [];
    compose_controller(state).handle_requests((request) => {
        requests.push(request);
    });
    container.querySelector<HTMLButtonElement>(".channel-new-topic-button")!.click();
    expect(window.location.hash).toBe("#inbox");
    expect(requests).toHaveLength(1);
    window.location.hash = "";
});

it("starts a new topic from a view without a compose box in the channel", () => {
    window.location.hash = "#scheduled";
    const {container} = render_sidebar(undefined, make_state(), "#scheduled");
    container
        .querySelector('.channel-row[href^="#narrow/channel/9-"]')!
        .parentElement!.querySelector<HTMLButtonElement>(".channel-new-topic-button")!
        .click();
    expect(window.location.hash).toBe("#narrow/channel/9-Denmark");
    window.location.hash = "";
});

it("shows the conversations when the filter matches the heading", () => {
    const {container} = render_sidebar(undefined);
    filter(container, "direct");
    expect([...container.querySelectorAll(".dm-row")].map((row) => row_text(row).name)).toEqual([
        "King Hamlet",
        "King Hamlet, Othello, the Moor of Venice",
    ]);
});

it("remembers which sections are collapsed", () => {
    const titles = ["Views", "Direct messages", "Pinned channels"];
    const expanded = (container: HTMLElement): (string | null)[] =>
        titles.map((title) => section_toggle(container, title).getAttribute("aria-expanded"));
    const toggle_all = (container: HTMLElement): void => {
        for (const title of titles) {
            section_toggle(container, title).click();
        }
        flush();
    };
    const first = render_sidebar(undefined);
    expect(expanded(first.container)).toEqual(["true", "true", "true"]);
    toggle_all(first.container);
    dispose?.();
    const second = render_sidebar(undefined);
    expect(expanded(second.container)).toEqual(["false", "false", "false"]);
    toggle_all(second.container);
    dispose?.();
    const third = render_sidebar(undefined);
    expect(expanded(third.container)).toEqual(["true", "true", "true"]);
});

it("collapses a section left with only muted channels", () => {
    const state = make_state();
    state.channel_folders = {1: make_channel_folder({id: 1, name: "Engineering", order: 1})};
    state.channels[11]!.folder_id = 1;
    const {container, set_state} = render_sidebar(undefined, state);
    const expanded = (): string | null =>
        section_toggle(container, "Engineering").getAttribute("aria-expanded");
    const shown_channels = (): number =>
        section_toggle(container, "Engineering")
            .closest(".left-sidebar-section")!
            .querySelectorAll(":scope .channel-row").length;
    expect(expanded()).toBe("true");
    set_state((draft) => {
        draft.channels[11]!.is_muted = true;
    });
    flush();
    expect(expanded()).toBe("false");
    expect(shown_channels()).toBe(0);
    // Opening it shows the muted channel.
    section_toggle(container, "Engineering").click();
    flush();
    expect(expanded()).toBe("true");
    expect(shown_channels()).toBe(1);
});

it("keeps channels collapsed when the user stops showing folders", () => {
    const state = make_state();
    state.channel_folders = {
        1: make_channel_folder({id: 1, name: "Engineering", order: 1}),
        2: make_channel_folder({id: 2, name: "Design", order: 2}),
    };
    state.channels[11]!.folder_id = 1;
    const {container, set_state} = render_sidebar(undefined, state);
    const show_folders = (value: boolean): void => {
        set_state((draft) => {
            draft.user_settings.web_left_sidebar_show_channel_folders = value;
        });
        flush();
    };
    const expanded = (title: string): string | null =>
        section_toggle(container, title).getAttribute("aria-expanded");
    section_toggle(container, "Other").click();
    flush();
    // A folder was open, so its channels stay in sight.
    show_folders(false);
    expect(expanded("Other")).toBe("true");
    section_toggle(container, "Other").click();
    flush();
    show_folders(true);
    expect(expanded("Other")).toBe("false");
    expect(expanded("Engineering")).toBe("false");
    show_folders(false);
    expect(expanded("Other")).toBe("false");
    section_toggle(container, "Other").click();
    flush();
    show_folders(true);
    expect(expanded("Engineering")).toBe("true");
});

it("lists channels in sidebar order, with muted ones on request", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    expect(channel_rows(container).map((row) => row_text(row))).toEqual([
        {name: "Scotland", count: ""},
        {name: "announce", count: ""},
        {name: "core team", count: "1"},
        {name: "Denmark", count: "2"},
    ]);
    const toggle = hidden_channels_toggle(container);
    expect(toggle && row_text(toggle)).toEqual({name: "1 muted", count: "1"});
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    toggle?.click();
    flush();
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    // The channel's own row shows its count now.
    expect(toggle && row_text(toggle).count).toBe("");
    expect(channel_rows(container).map((row) => row_text(row))).toContainEqual({
        name: "Verona",
        count: "1",
    });
    const muted = [...container.querySelectorAll(":scope .channel-item.is-muted .row-name")];
    expect(muted.map((name) => name.textContent)).toEqual(["Verona"]);
});

it("names the channels it keeps behind the toggle", () => {
    const state = make_state();
    state.user_settings.demote_inactive_streams = "always";
    state.channels[12]!.is_recently_active = false;
    const {container, set_state} = render_sidebar(undefined, state);
    expect(hidden_channels_toggle(container)?.querySelector(".row-name")?.textContent).toBe(
        "2 inactive or muted",
    );
    set_state((draft) => {
        draft.channels[10]!.is_muted = false;
        draft.channels[10]!.is_recently_active = true;
    });
    expect(hidden_channels_toggle(container)?.textContent).toBe("1 inactive");
});

it("shows a hidden channel while it is the current one", () => {
    const {container} = render_sidebar({kind: "channel", channel_id: 10});
    expect(hidden_channels_toggle(container)?.getAttribute("aria-expanded")).toBe("false");
    expect(channel_rows(container).map((row) => row_text(row).name)).toContain("Verona");
    expect(container.querySelector(".topic-row")?.textContent).toBe("plays1");
});

it("counts channels as Zulip does, and masks counts as the setting says", () => {
    // In the muted channel, which shows it although it is muted.
    const {container, set_state} = render_sidebar({kind: "channel", channel_id: 10});
    const counts = (): Record<string, string> =>
        Object.fromEntries(
            channel_rows(container).map((row) => [
                row_text(row).name,
                `${row_text(row).count}${row.querySelector(".unread-count-masked") === null ? "" : " masked"}`,
            ]),
        );
    // The muted channel's count is a dot.
    expect(counts()).toMatchObject({"core team": "1", Denmark: "2", Verona: "1 masked"});
    set_state((draft) => {
        draft.user_settings.web_stream_unreads_count_display_policy = "no_channels";
    });
    expect(counts()).toMatchObject({
        "core team": "1 masked",
        Denmark: "2 masked",
        Verona: "1 masked",
    });
    set_state((draft) => {
        draft.user_settings.web_stream_unreads_count_display_policy = "all_channels";
        // A muted topic's unread messages leave the channel's count.
        draft.user_topics = make_user_topics({9: {lunch: "muted"}});
    });
    expect(counts()).toMatchObject({"core team": "1", Denmark: "", Verona: "1"});
});

it("links channels to their narrows", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    expect(channel_rows(container).map((row) => row.getAttribute("href"))).toEqual([
        "#narrow/channel/13-Scotland",
        "#narrow/channel/12-announce",
        "#narrow/channel/11-core-team",
        "#narrow/channel/9-Denmark",
    ]);
});

it("shows each channel's privacy icon in its color", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    const icons = channel_rows(container).map(
        (row) =>
            /zulip-icon-\w+/.exec(
                row.querySelector(".channel-icon")?.getAttribute("class") ?? "",
            )?.[0],
    );
    expect(icons).toEqual([
        "zulip-icon-hashtag",
        "zulip-icon-globe",
        "zulip-icon-lock",
        "zulip-icon-hashtag",
    ]);
    const denmark = channel_rows(container)[3]?.closest<HTMLElement>(".channel-item");
    expect(denmark?.style.getPropertyValue("--color-sidebar-channel")).toBe("#42c071");
});

it("highlights the current channel and shows its topics", () => {
    const {container} = render_sidebar({kind: "channel", channel_id: 9});
    expect(container.querySelectorAll(".view-row[aria-current]")).toHaveLength(0);

    const active = container.querySelectorAll(".channel-item.is-active");
    expect(active).toHaveLength(1);
    expect(active[0]?.querySelector(".row-name")?.textContent).toBe("Denmark");
    expect(active[0]?.querySelector(".channel-row")?.getAttribute("aria-current")).toBe("page");

    const topic_rows = [...container.querySelectorAll(".topic-row")];
    expect(topic_rows.map((row) => [row_text(row), row.getAttribute("href")])).toEqual([
        [{name: "lunch", count: "2"}, "#narrow/channel/9-Denmark/topic/lunch/with/30"],
        [{name: "✔ plans", count: ""}, "#narrow/channel/9-Denmark/topic/.E2.9C.94.20plans/with/20"],
        [{name: "general chat", count: ""}, "#narrow/channel/9-Denmark/topic//with/10"],
    ]);
    expect(topic_rows[1]?.querySelector(".topic-label-check")).not.toBeNull();
    expect(topic_rows[2]?.querySelector(".topic-name-empty")).not.toBeNull();
    expect(container.querySelectorAll(".topic-item.is-active")).toHaveLength(0);
});

it("names the empty topic as the realm does", () => {
    const state = make_state();
    state.realm.realm_empty_topic_display_name = "misc";
    const {container} = render_sidebar({kind: "channel", channel_id: 9}, state);
    expect(container.querySelector(".topic-name-empty")?.textContent).toBe("misc");
});

it("highlights the current topic, not its channel", () => {
    const {container} = render_sidebar({kind: "topic", channel_id: 9, topic: "LUNCH"});
    expect(container.querySelectorAll(".channel-item.is-active")).toHaveLength(0);
    const active = container.querySelectorAll(":scope .topic-item.is-active .topic-row");
    expect(active).toHaveLength(1);
    expect(active[0]?.textContent).toBe("lunch2");
    expect(active[0]?.getAttribute("aria-current")).toBe("page");
});

it("puts the open channel on paper, with its topics", () => {
    const {container, set_narrow} = render_sidebar({kind: "channel", channel_id: 9});
    const open_channels = (): (string | undefined)[] =>
        [...container.querySelectorAll(".channel-item-open")].map(
            (item) => item.querySelector(".row-name")?.textContent,
        );
    expect(open_channels()).toEqual(["Denmark"]);
    set_narrow({kind: "topic", channel_id: 9, topic: "lunch"});
    expect(open_channels()).toEqual(["Denmark"]);
    set_narrow({kind: "channel", channel_id: 12});
    expect(open_channels()).toEqual(["announce"]);
    set_narrow({kind: "combined_feed"});
    expect(open_channels()).toEqual([]);

    // Zoomed in, the channel is all that the sidebar shows.
    set_narrow({kind: "channel", channel_id: 9});
    container
        .querySelector<HTMLButtonElement>(
            ":scope .channel-item-open > .channel-search-topics-button",
        )!
        .click();
    flush();
    expect(container.querySelectorAll(".channel-item")).toHaveLength(1);
    expect(open_channels()).toEqual([]);
});

it("highlights the channel or topic of a filter narrow, as Zulip", () => {
    const active_names = (container: HTMLElement): (string | null | undefined)[] => [
        ...[
            ...container.querySelectorAll(":scope .channel-item.is-active .channel-row .row-name"),
        ].map((row) => row.textContent),
        ...[...container.querySelectorAll(":scope .topic-item.is-active .topic-row")].map(
            (row) => row.textContent,
        ),
    ];
    const {container, set_narrow} = render_sidebar({
        kind: "filter",
        terms: [
            {operator: "channel", operand: 9, negated: false},
            {operator: "date", operand: "2024-01-01", negated: false},
        ],
    });
    expect(active_names(container)).toEqual(["Denmark"]);
    expect(container.querySelectorAll(".topic-row").length).toBeGreaterThan(0);

    set_narrow({
        kind: "filter",
        terms: [
            {operator: "channel", operand: 9, negated: false},
            {operator: "topic", operand: "lunch", negated: false},
            {operator: "search", operand: "pizza", negated: false},
        ],
    });
    expect(active_names(container)).toEqual(["lunch2"]);

    // With two topics, the channel is highlighted. Negated or
    // unlisted channels count for nothing.
    set_narrow({
        kind: "filter",
        terms: [
            {operator: "channel", operand: 9, negated: false},
            {operator: "topic", operand: "lunch", negated: false},
            {operator: "topic", operand: "dinner", negated: false},
        ],
    });
    expect(active_names(container)).toEqual(["Denmark"]);
    for (const terms of [
        [{operator: "channel", operand: 9, negated: true} as const],
        [{operator: "channel", operand: 99, negated: false} as const],
        [{operator: "search", operand: "pizza", negated: false} as const],
    ]) {
        set_narrow({kind: "filter", terms});
        expect(active_names(container)).toEqual([]);
        expect(container.querySelectorAll(".topic-row")).toHaveLength(0);
    }
});

it("keeps the current channel in view when a channel is pinned", async () => {
    const {set_state} = render_sidebar({kind: "channel", channel_id: 9});
    const next_frame = async (): Promise<unknown> =>
        new Promise((resolve) => {
            requestAnimationFrame(resolve);
        });
    await next_frame();
    const get_rect = vi
        .spyOn(Element.prototype, "getBoundingClientRect")
        .mockImplementation(function (this: Element) {
            return this.matches(".left-sidebar-scroll")
                ? new DOMRect(0, 0, 200, 100)
                : new DOMRect(0, 500, 200, 20);
        });
    const scroll = vi.fn<(this: Element) => void>();
    Element.prototype.scrollIntoView = scroll;
    const set_pinned = async (pinned: boolean): Promise<void> => {
        set_state((state) => {
            state.channels[11]!.pin_to_top = pinned;
        });
        flush();
        await next_frame();
    };
    await set_pinned(true);
    expect(scroll.mock.contexts.map((row) => row.textContent)).toEqual([
        expect.stringContaining("Denmark"),
    ]);
    // Unpinning may be meant to get a channel out of sight.
    await set_pinned(false);
    expect(scroll).toHaveBeenCalledTimes(1);
    get_rect.mockRestore();
});

it("goes back to the current row only for another view", async () => {
    const {set_state, set_narrow} = render_sidebar({kind: "topic", channel_id: 9, topic: "lunch"});
    const next_frame = async (): Promise<unknown> =>
        new Promise((resolve) => {
            requestAnimationFrame(resolve);
        });
    await next_frame();
    const get_rect = vi
        .spyOn(Element.prototype, "getBoundingClientRect")
        .mockImplementation(function (this: Element) {
            return this.matches(".left-sidebar-scroll")
                ? new DOMRect(0, 0, 200, 100)
                : new DOMRect(0, 500, 200, 20);
        });
    const scroll = vi.fn<(this: Element) => void>();
    Element.prototype.scrollIntoView = scroll;
    set_state((state) => {
        state.topics[9] = [{topic: "new", max_message_id: 900}, ...(state.topics[9] ?? [])];
    });
    flush();
    await next_frame();
    expect(scroll).not.toHaveBeenCalled();
    set_narrow({kind: "topic", channel_id: 9, topic: "new"});
    await next_frame();
    expect(scroll.mock.contexts.map((row) => row.textContent)).toEqual(["new"]);
    get_rect.mockRestore();
});

it("shows a current topic with no messages", () => {
    const {container} = render_sidebar({kind: "topic", channel_id: 12, topic: "new topic"});
    const rows = [...container.querySelectorAll(".topic-row")];
    expect(rows.map((row) => row.textContent)).toEqual(["new topic"]);
});

it("shows no topic list for a channel without topics", () => {
    const {container} = render_sidebar({kind: "channel", channel_id: 12});
    expect(container.querySelectorAll(".topic-list")).toHaveLength(0);
});

function eight_topics(): AppState {
    const state = make_state();
    state.topics[9] = Array.from({length: 8}, (_, i) => ({
        topic: `topic ${i}`,
        max_message_id: 100 - i,
    }));
    state.unread_channel_messages = {1: {stream_id: 9, topic: "topic 7"}};
    state.unread_topic_counts = count_unread_topics(state.unread_channel_messages);
    return state;
}

function topic_names(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".topic-row:not(.left-sidebar-more-row)")].map(
        (row) => row_text(row).name,
    );
}

function show_all_topics_row(container: HTMLElement): HTMLButtonElement | null {
    return container.querySelector(":scope .topic-list .left-sidebar-more-row");
}

it("tells of unread messages in the topics it leaves out", () => {
    const state = eight_topics();
    const {container, set_state} = render_sidebar({kind: "channel", channel_id: 9}, state);
    expect(show_all_topics_row(container)!.classList).not.toContain("left-sidebar-more-row-unread");
    // More unread topics than the list shows.
    set_state((draft) => {
        draft.topics[9] = Array.from({length: 20}, (_, i) => ({
            topic: `topic ${i}`,
            max_message_id: 100 - i,
        }));
        draft.unread_channel_messages = Object.fromEntries(
            Array.from({length: 20}, (_, i) => [100 - i, {stream_id: 9, topic: `topic ${i}`}]),
        );
        draft.unread_topic_counts = count_unread_topics(draft.unread_channel_messages);
    });
    const row = show_all_topics_row(container)!;
    expect(row.textContent).toMatch(/^All topics\d+$/);
    expect(row.classList).toContain("left-sidebar-more-row-unread");
});

it("zooms in to all topics, until the channel changes", () => {
    const state = eight_topics();
    state.user_topics = make_user_topics({9: {"topic 1": "muted"}});
    const {container, set_narrow} = render_sidebar({kind: "channel", channel_id: 9}, state);
    // The unread topic 7 is shown with the six newest that are not
    // muted.
    expect(topic_names(container)).toEqual([
        "topic 0",
        "topic 2",
        "topic 3",
        "topic 4",
        "topic 5",
        "topic 6",
        "topic 7",
    ]);
    expect(show_all_topics_row(container)?.textContent).toBe("All topics");
    show_all_topics_row(container)?.click();
    flush();

    // Zoomed in, the sidebar shows only the channel, with every topic,
    // muted ones too.
    expect(container.querySelector(".left-sidebar-topics-zoomed")).not.toBeNull();
    expect(channel_rows(container).map((row) => row_text(row).name)).toEqual(["Denmark"]);
    expect(topic_names(container)).toHaveLength(8);
    expect(show_all_topics_row(container)).toBeNull();
    expect(view_rows(container)).toHaveLength(0);
    // The sidebar's own filter hides.
    expect(
        container
            .querySelector(".left-sidebar-filter-input:not(.left-sidebar-topic-filter-input)")
            ?.closest<HTMLElement>(".left-sidebar-top")?.hidden,
    ).toBe(true);

    // Another topic of the channel stays zoomed in; another channel
    // zooms out.
    set_narrow({kind: "topic", channel_id: 9, topic: "topic 3"});
    expect(container.querySelector(".left-sidebar-topics-zoomed")).not.toBeNull();
    expect(container.querySelector(".topic-item.is-active")?.textContent).toBe("topic 3");
    set_narrow({kind: "channel", channel_id: 10});
    expect(container.querySelector(".left-sidebar-topics-zoomed")).toBeNull();
    set_narrow({kind: "channel", channel_id: 9});
    expect(show_all_topics_row(container)?.textContent).toBe("All topics");
});

it("starts a new topic with what the user looked for in all topics", () => {
    const {container, state, set_state} = render_sidebar(
        {kind: "channel", channel_id: 9},
        eight_topics(),
    );
    const new_topic_row = (): HTMLButtonElement | null =>
        container.querySelector(".left-sidebar-new-topic-row");
    show_all_topics_row(container)?.click();
    flush();
    // The rest of the topics are on their way.
    expect(container.querySelector(".left-sidebar-loading-topics")?.textContent).toBe("Loading…");
    expect(new_topic_row()).toBeNull();
    set_state((draft) => {
        draft.fetched_topics[9] = true;
        draft.realm.max_topic_length = 6;
    });
    expect(container.querySelector(".left-sidebar-loading-topics")).toBeNull();

    // A filter starts at the top of the list, and without it the list
    // is where it was.
    const scroller = container.querySelector<HTMLElement>(".left-sidebar-scroll")!;
    scroller.scrollTop = 120;
    const input = container.querySelector<HTMLInputElement>(".left-sidebar-topic-filter-input")!;
    const type = (text: string): void => {
        input.value = text;
        input.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
    };
    type("picnic plans");
    expect(scroller.scrollTop).toBe(0);
    type("");
    expect(scroller.scrollTop).toBe(120);
    type("picnic plans");

    const requests: ComposeRequest[] = [];
    compose_controller(state).handle_requests((request) => {
        requests.push(request);
    });
    new_topic_row()?.click();
    expect(requests).toMatchObject([
        {kind: "start", options: {channel_id: 9, topic: "picnic", trigger: "new_topic_button"}},
    ]);

    // Not where the user may not post.
    set_state((draft) => {
        draft.channels[9]!.can_send_message_group = {direct_members: [], direct_subgroups: []};
    });
    expect(new_topic_row()).toBeNull();
    expect(container.querySelector(".channel-new-topic-button")).toBeNull();
});

it("zooms in again when going back to where it was zoomed in", () => {
    const state = eight_topics();
    const {container, set_narrow} = render_sidebar({kind: "channel", channel_id: 9}, state);
    const zoomed = (): Element | null => container.querySelector(".left-sidebar-topics-zoomed");
    show_all_topics_row(container)?.click();
    flush();
    // Another topic of the channel is zoomed in too.
    set_narrow({kind: "topic", channel_id: 9, topic: "topic 3"});
    const zoomed_entry: unknown = window.history.state;

    set_narrow({kind: "channel", channel_id: 10});
    expect(zoomed()).toBeNull();
    set_narrow({kind: "topic", channel_id: 9, topic: "topic 3"}, "", zoomed_entry);
    expect(zoomed()).not.toBeNull();
    expect(topic_names(container)).toHaveLength(8);

    // Zooming out is kept too.
    container.querySelector<HTMLElement>(".left-sidebar-topics-back")?.click();
    flush();
    expect(zoomed()).toBeNull();
    const list_entry: unknown = window.history.state;
    set_narrow({kind: "channel", channel_id: 10});
    set_narrow({kind: "topic", channel_id: 9, topic: "topic 3"}, "", list_entry);
    expect(zoomed()).toBeNull();
});

it("keeps the direct messages' heading while zoomed in to topics", () => {
    const state = eight_topics();
    state.unread_message_ids[90] = true;
    state.unread_direct_messages[90] = "8";
    state.unread_direct_message_counts = {8: 1};
    const {container} = render_sidebar({kind: "channel", channel_id: 9}, state);
    const headings = (): HTMLButtonElement[] => [
        ...container.querySelectorAll<HTMLButtonElement>(
            ":scope .dm-section .left-sidebar-section-toggle",
        ),
    ];
    // Hide the conversations first.
    headings()[0]!.click();
    flush();
    expect(headings()[0]!.getAttribute("aria-expanded")).toBe("false");
    show_all_topics_row(container)?.click();
    flush();

    expect(headings()).toHaveLength(1);
    expect(headings()[0]!.closest(".left-sidebar-zoomed-dms")).not.toBeNull();
    expect(headings()[0]!.querySelector(".left-sidebar-section-count")?.textContent).toBe("1");

    // It goes back, and shows the conversations.
    headings()[0]!.click();
    flush();
    expect(container.querySelector(".left-sidebar-topics-zoomed")).toBeNull();
    expect(headings()).toHaveLength(1);
    expect(headings()[0]!.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(headings()[0]);
});

it("filters the zoomed-in topics, and goes back to the channels", () => {
    const {container} = render_sidebar({kind: "channel", channel_id: 9}, eight_topics());
    show_all_topics_row(container)?.click();
    flush();
    const input = container.querySelector<HTMLInputElement>(".left-sidebar-topic-filter-input")!;
    input.value = "topic 5";
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
    expect(topic_names(container)).toEqual(["topic 5"]);

    input.value = "nothing";
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
    expect(topic_names(container)).toEqual([]);
    expect(container.querySelector(".left-sidebar-empty")?.textContent).toBe(
        "No topics match your filters.",
    );

    // Esc in the filter clears it; Esc again goes back.
    input.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
    flush();
    expect(input.value).toBe("");
    expect(topic_names(container)).toHaveLength(8);
    window.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", code: "Escape"}));
    flush();
    expect(container.querySelector(".left-sidebar-topics-zoomed")).toBeNull();
    expect(topic_names(container)).toHaveLength(7);

    show_all_topics_row(container)?.click();
    flush();
    const back = container.querySelector<HTMLButtonElement>(".left-sidebar-topics-back")!;
    back.focus();
    back.click();
    flush();
    expect(container.querySelector(".left-sidebar-topics-zoomed")).toBeNull();
    // The focus does not get lost with the button.
    expect(document.activeElement).toBe(container.querySelector('[data-channel-id="9"]'));
});

it("filters the zoomed-in topics by whether they are resolved", () => {
    const state = make_state();
    state.user_topics = make_user_topics({9: {lunch: "followed"}});
    const {container} = render_sidebar({kind: "channel", channel_id: 9}, state);
    container
        .querySelector<HTMLButtonElement>(
            ":scope .channel-item.is-active > .channel-search-topics-button",
        )
        ?.click();
    flush();
    const input = container.querySelector<HTMLInputElement>(".left-sidebar-topic-filter-input")!;
    const type = (text: string): void => {
        input.value = text;
        input.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
    };
    const options = (): string[] =>
        [...container.querySelectorAll("[role='option']")].map((option) => option.textContent);
    type("is");
    expect(options()).toEqual([]);
    type("is:");
    expect(options()).toEqual(["unresolved", "resolved", "followed"]);
    input.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
    flush();
    input.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
    flush();
    expect(container.querySelector(".topic-filter-pill")?.textContent).toBe("resolved");
    expect(input.value).toBe("");
    expect(topic_names(container)).toEqual(["✔ plans"]);

    // Picking another filter replaces it.
    type("is:f");
    container.querySelector<HTMLElement>("[role='option']")?.click();
    flush();
    expect(container.querySelector(".topic-filter-pill")?.textContent).toBe("followed");
    expect(topic_names(container)).toEqual(["lunch"]);

    // Backspace in the empty field removes it.
    input.setSelectionRange(0, 0);
    input.dispatchEvent(new KeyboardEvent("keydown", {key: "Backspace", bubbles: true}));
    flush();
    expect(container.querySelector(".topic-filter-pill")).toBeNull();
    expect(topic_names(container)).toHaveLength(3);
});

it("zooms in from a channel's search button", () => {
    const {container} = render_sidebar({kind: "channel", channel_id: 9});
    const scotland = channel_rows(container).find((row) => row_text(row).name === "Scotland");
    scotland?.parentElement
        ?.querySelector<HTMLButtonElement>(".channel-search-topics-button")
        ?.click();
    flush();
    // It goes to the channel, which keeps the zoom.
    expect(window.location.hash).toBe("#narrow/channel/13-Scotland");
    expect(channel_rows(container).map((row) => row_text(row).name)).toEqual(["Scotland"]);
    expect(container.querySelector(".channel-search-topics-button")).toBeNull();
    window.location.hash = "";
});

it("marks channels and sections with unread mentions", () => {
    const state = make_state();
    const {container, set_state} = render_sidebar(undefined, state);
    const marker_of = (element: Element | null | undefined): string | null | undefined =>
        element?.querySelector(".unread-mention-marker")?.getAttribute("class");
    const denmark = channel_rows(container).find((row) => row_text(row).name === "Denmark");
    expect(marker_of(denmark)).toBeUndefined();
    expect(marker_of(section_toggle(container, "Other"))).toBeUndefined();
    set_state((draft) => {
        const message_id = Object.entries(draft.unread_channel_messages).find(
            ([, place]) => place.stream_id === 9,
        )![0];
        draft.unread_mention_ids[Number(message_id)] = true;
    });
    flush();
    expect(marker_of(denmark)).toBe("unread-mention-marker");
    expect(marker_of(section_toggle(container, "Other"))).toBe("unread-mention-marker");
    set_state((draft) => {
        draft.user_topics = make_user_topics({9: {lunch: "muted"}});
    });
    flush();
    expect(marker_of(denmark)).toContain("unread-mention-marker-muted");
});

it("marks mentioned, followed and muted topics, live", () => {
    const state = make_state();
    state.unread_mention_ids = unread(1);
    state.unread_mention_count = 1;
    state.user_topics = make_user_topics({9: {"✔ plans": "followed", "": "muted"}});
    const {container, set_state} = render_sidebar({kind: "topic", channel_id: 9, topic: ""}, state);
    const items = (): Element[] => [
        ...container.querySelectorAll(":scope .topic-list .topic-item"),
    ];
    const markers = (): string[] =>
        items().map((item) =>
            item.querySelector(".unread-mention-marker") === null
                ? (item.querySelector(".topic-policy-marker")?.getAttribute("aria-label") ?? "")
                : "@",
        );
    expect(markers()).toEqual(["@", "You follow this topic.", "You have muted this topic."]);
    // The current topic is shown though muted, faded.
    expect(items().map((item) => item.classList.contains("is-muted"))).toEqual([
        false,
        false,
        true,
    ]);

    set_state((draft) => {
        remove_unread(draft, 1);
        draft.user_topics = make_user_topics({9: {lunch: "followed"}});
    });
    expect(markers()).toEqual(["You follow this topic.", "", ""]);
    expect(items().some((item) => item.classList.contains("is-muted"))).toBe(false);
});

it("fades the topics of a muted channel that are not unmuted", () => {
    const state = make_state();
    state.topics[10] = [
        {topic: "plays", max_message_id: 40},
        {topic: "poems", max_message_id: 30},
    ];
    state.user_topics = make_user_topics({10: {poems: "unmuted"}});
    const {container} = render_sidebar({kind: "channel", channel_id: 10}, state);
    const items = [...container.querySelectorAll(":scope .topic-list .topic-item")];
    // The unmuted topic comes first.
    expect(items.map((item) => [row_text(item).name, item.classList.contains("is-muted")])).toEqual(
        [
            ["poems", false],
            ["plays", true],
        ],
    );
});

it("marks a mention among the topics left out", () => {
    const state = make_state();
    state.topics[9] = Array.from({length: 12}, (_, i) => ({
        topic: `topic ${i}`,
        max_message_id: 100 - i,
    }));
    state.unread_channel_messages = Object.fromEntries(
        Array.from({length: 6}, (_, i) => [i + 1, {stream_id: 9, topic: `topic ${i + 6}`}]),
    );
    state.unread_message_ids = unread(1, 2, 3, 4, 5, 6);
    state.unread_topic_counts = count_unread_topics(state.unread_channel_messages);
    state.unread_mention_ids = unread(6);
    state.unread_mention_count = 1;
    const {container} = render_sidebar({kind: "channel", channel_id: 9}, state);
    const more = container.querySelector(":scope .topic-list .left-sidebar-more-row");
    expect(more?.querySelector(".unread-mention-marker")).not.toBeNull();
    expect(more?.querySelector(".unread-count")?.textContent).toBe("2");
});

it("tells what a view holds in its tooltip", () => {
    const state = make_state();
    state.user_settings.web_home_view = "inbox";
    state.starred_message_count = 2;
    // The sidebar's number may be hidden; the tooltip still has it.
    state.user_settings.starred_message_counts = false;
    const {container} = render_sidebar(undefined, state);
    mark_keyboard_used();
    const tooltip_of = (name: string): string | undefined => {
        view_row(container, name).focus();
        flush();
        const text = document.querySelector("[role='tooltip']")?.textContent;
        view_row(container, name).blur();
        flush();
        return text;
    };
    expect(tooltip_of("Starred messages")).toBe("Starred messages*You have 2 starred messages.");
    expect(tooltip_of("Drafts")).toBe("DraftsDYou have no drafts.");
    expect(tooltip_of("Inbox")).toMatch(/unread messages?\.This is your home view\.$/);
    expect(tooltip_of("Reactions")).toBe("Reactions to your messages");
});

it("collapses and expands sections", () => {
    const {container} = render_sidebar({kind: "channel", channel_id: 9});
    const views = section_toggle(container, "Views");
    const views_list = document.querySelector<HTMLElement>(
        `#${views.getAttribute("aria-controls")}`,
    );
    expect(views.getAttribute("aria-expanded")).toBe("true");
    expect(views_list?.hidden).toBe(false);

    views.click();
    flush();
    expect(views.getAttribute("aria-expanded")).toBe("false");
    expect(views_list?.hidden).toBe(true);

    views.click();
    flush();
    expect(views.getAttribute("aria-expanded")).toBe("true");
    expect(views_list?.hidden).toBe(false);

    // A collapsed channel section keeps the current channel, and
    // shows its unread count.
    const channels = section_toggle(container, "Other");
    channels.click();
    flush();
    expect(channels.getAttribute("aria-expanded")).toBe("false");
    expect(channels.querySelector(".left-sidebar-section-count")?.textContent).toBe("3");
    const shown = channel_rows(container).filter((row) => row.closest("[hidden]") === null);
    expect(shown.map((row) => row_text(row).name)).toEqual(["Scotland", "Denmark"]);
    expect(
        [...container.querySelectorAll(".topic-row")].filter(
            (row) => row.closest("[hidden]") === null,
        ),
    ).toHaveLength(3);

    channels.click();
    flush();
    expect(channel_rows(container).filter((row) => row.closest("[hidden]") === null)).toHaveLength(
        4,
    );
});

it("keeps the current conversation in collapsed direct messages", () => {
    const {container} = render_sidebar({kind: "dm", user_ids: [8, 12]});
    const toggle = section_toggle(container, "Direct messages");
    toggle.click();
    flush();
    expect(toggle.querySelector(".left-sidebar-section-count")?.textContent).toBe("1");
    const shown = [...container.querySelectorAll(".dm-row")].filter(
        (row) => row.closest("[hidden]") === null,
    );
    expect(shown.map((row) => row_text(row).name)).toEqual([
        "King Hamlet, Othello, the Moor of Venice",
    ]);
});

it("groups channels into folders when the user shows them", () => {
    const state = make_state();
    state.channel_folders = {1: make_channel_folder({id: 1, name: "Engineering", order: 1})};
    state.channels[11]!.folder_id = 1;
    const {container, set_state} = render_sidebar(undefined, state);
    const titles = (): string[] =>
        [...container.querySelectorAll(".left-sidebar-title")].map((title) => title.textContent);
    expect(titles()).toEqual([
        "Views",
        "Direct messages",
        "Pinned channels",
        "Engineering",
        "Other",
    ]);
    set_state((draft) => {
        draft.user_settings.web_left_sidebar_show_channel_folders = false;
    });
    expect(titles()).toEqual(["Views", "Direct messages", "Pinned channels", "Other"]);
});

it("expands and collapses all sections from its menu", () => {
    const state = make_state();
    state.channel_folders = {1: make_channel_folder({id: 1, name: "Engineering", order: 1})};
    state.channels[11]!.folder_id = 1;
    const {container} = render_sidebar(undefined, state);
    const button = container.querySelector<HTMLButtonElement>(
        ":scope .left-sidebar-top .left-sidebar-filter-menu-button",
    )!;
    expect(button.getAttribute("aria-label")).toBe("Show channel folders");
    button.click();
    flush();
    const request = open_popover();
    if (request?.kind !== "left_sidebar_menu") {
        throw new Error("No left sidebar menu");
    }
    const expanded = (): (string | null)[] =>
        [...container.querySelectorAll(".left-sidebar-section-toggle")].map((toggle) =>
            toggle.getAttribute("aria-expanded"),
        );
    request.set_all_collapsed(true);
    flush();
    expect(expanded()).toEqual(["false", "false", "false", "false", "false"]);
    request.set_all_collapsed(false);
    flush();
    expect(expanded()).toEqual(["true", "true", "true", "true", "true"]);
});

it("has a menu for each channel folder", () => {
    const state = make_state();
    state.channel_folders = {1: make_channel_folder({id: 1, name: "Engineering", order: 1})};
    state.channels[11]!.folder_id = 1;
    const {container} = render_sidebar(undefined, state);
    const buttons = [
        ...container.querySelectorAll<HTMLButtonElement>(".left-sidebar-folder-menu-button"),
    ];
    expect(
        buttons.map(
            (button) =>
                button.closest(".left-sidebar-section-header")?.querySelector(".left-sidebar-title")
                    ?.textContent,
        ),
    ).toEqual(["Engineering"]);
    buttons[0]!.click();
    flush();
    expect(open_popover()).toMatchObject({kind: "channel_folder", folder_id: 1});
    expect(buttons[0]!.getAttribute("aria-expanded")).toBe("true");
});

it("filters views, conversations, channels and topics", () => {
    const {container} = render_sidebar({kind: "channel", channel_id: 9});
    const shown_names = (): string[] =>
        [
            ...container.querySelectorAll(
                ".left-sidebar-row:not(.left-sidebar-topic-search-offer)",
            ),
        ].map((row) => row_text(row).name);

    const input = filter(container, "den");
    expect(shown_names()).toEqual(["Denmark", "lunch", "✔ plans", "general chat"]);

    filter(container, "lunch");
    expect(shown_names()).toEqual(["Denmark", "lunch"]);

    filter(container, "hamlet");
    expect(shown_names()).toEqual(["King Hamlet", "King Hamlet, Othello, the Moor of Venice"]);

    filter(container, "star");
    expect(shown_names()).toEqual(["Starred messages"]);

    // Muted channels are found too, without the toggle.
    filter(container, "ver");
    expect(shown_names()).toEqual(["Verona"]);
    expect(hidden_channels_toggle(container)).toBeNull();

    filter(container, "topic:zzz");
    expect(shown_names()).toEqual([]);
    expect(container.querySelector(".left-sidebar-empty")?.textContent).toBe("No matches.");

    // Esc clears the filter.
    input.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
    flush();
    expect(input.value).toBe("");
    expect(container.querySelector(".left-sidebar-empty")).toBeNull();
    expect(shown_names()).toContain("Scotland");
});

it("finds several titles separated by commas", () => {
    const {container} = render_sidebar(undefined);
    filter(container, "starred, inbox");
    const shown_names = (): string[] =>
        [
            ...container.querySelectorAll(
                ".left-sidebar-row:not(.left-sidebar-topic-search-offer)",
            ),
        ].map((row) => row_text(row).name);
    expect(shown_names()).toEqual(["Inbox", "Starred messages"]);

    filter(container, "views");
    expect(shown_names()).toEqual(expect.arrayContaining(["Inbox", "Drafts", "Reactions"]));

    filter(container, "starred, direct");
    expect(shown_names()).toEqual([
        "Starred messages",
        "King Hamlet",
        "King Hamlet, Othello, the Moor of Venice",
    ]);
});

it("finds the current topic, even without messages", () => {
    const {container, set_narrow} = render_sidebar({
        kind: "topic",
        channel_id: 12,
        topic: "new idea",
    });
    filter(container, "idea");
    expect(container.querySelector(".topic-row")?.textContent).toBe("new idea");
    set_narrow({kind: "channel", channel_id: 12});
    expect(container.querySelector(".channel-row")).toBeNull();
});

it("searches the topics of every channel", () => {
    const {container} = render_sidebar({kind: "topic", channel_id: 9, topic: "lunch"});
    const shown_names = (): string[] =>
        [...container.querySelectorAll(".left-sidebar-row")].map((row) => row_text(row).name);
    const offer = (): HTMLButtonElement | null =>
        container.querySelector(".left-sidebar-topic-search-offer");

    filter(container, "p");
    expect(offer()).toBeNull();
    const input = filter(container, "pl");
    expect(offer()?.textContent).toBe("Search all topics for ‘pl’");
    // Only the current channel is found by its topics.
    expect(shown_names()).toEqual(["Search all topics for ‘pl’", "Denmark", "✔ plans"]);
    expect(container.querySelector(".left-sidebar-empty")).toBeNull();

    offer()!.click();
    flush();
    expect(input.value).toBe("topic: pl");
    expect(document.activeElement).toBe(input);
    expect(offer()).toBeNull();
    expect(shown_names()).toEqual(["Denmark", "✔ plans", "Verona", "plays"]);

    // The names of channels, views and people do not count.
    filter(container, "Topic:denmark");
    expect(shown_names()).toEqual([]);
    filter(container, "topic:");
    expect(shown_names()).toEqual([
        "Denmark",
        "lunch",
        "✔ plans",
        "general chat",
        "Verona",
        "plays",
    ]);
});

it("shows collapsed sections while filtering", () => {
    const {container} = render_sidebar(undefined);
    section_toggle(container, "Other").click();
    flush();
    filter(container, "den");
    expect(section_toggle(container, "Channels").getAttribute("aria-expanded")).toBe("true");
    filter(container, "");
    expect(section_toggle(container, "Other").getAttribute("aria-expanded")).toBe("false");
});

it("renders no landmark of its own", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    expect(container.querySelector("nav, [role]")).toBeNull();
    expect(
        [...container.querySelectorAll(":scope h2 .left-sidebar-title")].map(
            (title) => title.textContent,
        ),
    ).toEqual(["Views", "Direct messages", "Pinned channels", "Other"]);
});

it("updates counts live and pops changed counts", () => {
    const {container, set_state} = render_sidebar({kind: "channel", channel_id: 9});
    const denmark_count = (): Element | null =>
        container.querySelector(":scope .channel-item.is-active .channel-row .unread-count");
    expect(denmark_count()?.classList.contains("unread-count-pop")).toBe(false);

    set_state((draft) => {
        add_unread(draft, 6, {stream_id: 9, topic: "plans"});
    });
    expect(denmark_count()?.textContent).toBe("3");
    expect(denmark_count()?.classList.contains("unread-count-pop")).toBe(true);
    expect(row_text(view_row(container, "Inbox")).count).toBe("5");
    // Counts that did not change do not pop.
    const core_count = channel_rows(container)[2]?.querySelector(".unread-count");
    expect(core_count?.textContent).toBe("1");
    expect(core_count?.classList.contains("unread-count-pop")).toBe(false);

    denmark_count()?.dispatchEvent(new Event("animationend"));
    expect(denmark_count()?.classList.contains("unread-count-pop")).toBe(false);

    // Counts that drop to zero clear without a pop.
    set_state((draft) => {
        for (const message_id of [1, 2, 6]) {
            remove_unread(draft, message_id);
        }
    });
    expect(denmark_count()?.textContent).toBe("");
    expect(denmark_count()?.classList.contains("unread-count-pop")).toBe(false);
});

it("keeps topic rows across updates, so their counts pop", () => {
    const {container, set_state} = render_sidebar({kind: "channel", channel_id: 9});
    const plans_row = container.querySelectorAll(".topic-row")[1];
    set_state((draft) => {
        add_unread(draft, 6, {stream_id: 9, topic: "✔ plans"});
    });
    const rows = container.querySelectorAll(".topic-row");
    expect(rows[1]).toBe(plans_row);
    const count = plans_row?.querySelector(".unread-count");
    expect(count?.textContent).toBe("1");
    expect(count?.classList.contains("unread-count-pop")).toBe(true);
    expect(rows[0]?.querySelector(".unread-count")?.classList.contains("unread-count-pop")).toBe(
        false,
    );
});

it("follows narrow and channel changes", () => {
    const {container, set_state, set_narrow} = render_sidebar({kind: "combined_feed"});
    set_narrow({kind: "channel", channel_id: 9});
    expect(container.querySelector(":scope .channel-item.is-active .row-name")?.textContent).toBe(
        "Denmark",
    );

    set_state((draft) => {
        draft.channels[9]!.name = "Agincourt";
    });
    expect(channel_rows(container).map((row) => row_text(row).name)).toEqual([
        "Scotland",
        "Agincourt",
        "announce",
        "core team",
    ]);
    expect(container.querySelector(".topic-row")?.getAttribute("href")).toBe(
        "#narrow/channel/9-Agincourt/topic/lunch/with/30",
    );
});

it("leads to the Channels overlay", () => {
    const state = make_state();
    state.channel_folders = {1: make_channel_folder({id: 1, name: "Engineering", order: 1})};
    state.channels[11]!.folder_id = 1;
    const {container, set_state} = render_sidebar({kind: "combined_feed"}, state);
    const button_headings = (): (string | undefined)[] =>
        [...container.querySelectorAll(".browse-channels-button")].map(
            (button) =>
                button.closest(".left-sidebar-section-header")?.querySelector(".left-sidebar-title")
                    ?.textContent,
        );
    // Beside the last channels heading only.
    expect(button_headings()).toEqual(["Other"]);
    const button = container.querySelector(".browse-channels-button");
    expect(button?.getAttribute("href")).toBe("#channels/all");
    expect(button?.getAttribute("aria-label")).toBe("Browse channels");
    expect(container.querySelector(".browse-channels-link")).toBeNull();

    set_state((draft) => {
        draft.unsubscribed_channels[20] = make_channel_info({stream_id: 20});
    });
    const link = container.querySelector(".browse-channels-link");
    expect(link?.textContent).toBe("Browse 1 more channel");
    expect(link?.getAttribute("href")).toBe("#channels/available");
    set_state((draft) => {
        draft.unsubscribed_channels[21] = make_channel_info({stream_id: 21});
        // A private channel the user may not join is not counted.
        draft.unsubscribed_channels[22] = make_channel_info({stream_id: 22, invite_only: true});
    });
    expect(container.querySelector(".browse-channels-link")?.textContent).toBe(
        "Browse 2 more channels",
    );

    // Guests may not browse channels, not even web-public ones.
    set_state((draft) => {
        draft.unsubscribed_channels[21]!.is_web_public = true;
        draft.users[draft.current_user_id]!.is_guest = true;
    });
    expect(container.querySelector(".browse-channels-link")).toBeNull();
    set_state((draft) => {
        draft.users[draft.current_user_id]!.is_guest = false;
    });

    // Without other channels, it is beside the last folder.
    set_state((draft) => {
        for (const channel_id of [9, 10, 12]) {
            Reflect.deleteProperty(draft.channels, channel_id);
        }
    });
    expect(button_headings()).toEqual(["Engineering"]);

    // Users who may create channels are offered that instead.
    set_state((draft) => {
        draft.user_groups[14] = make_user_group({id: 14, name: "role:members", members: [11]});
        draft.unsubscribed_channels = {};
    });
    const create_button = container.querySelector(".browse-channels-button");
    // In the folder, whose heading the button is beside.
    expect(create_button?.getAttribute("href")).toBe("#channels/folders/1/new");
    expect(create_button?.getAttribute("aria-label")).toBe("Create a channel");
    expect(container.querySelector(".browse-channels-link")?.textContent).toBe("Create a channel");
    expect(container.querySelector(".browse-channels-link")?.getAttribute("href")).toBe(
        "#channels/new",
    );
});

it("offers to browse or create channels beside its filter", () => {
    const state = make_state();
    const {container, set_state} = render_sidebar(undefined, state);
    const add_button = (): HTMLElement =>
        container.querySelector<HTMLElement>(
            ":scope .left-sidebar-top .left-sidebar-add-channels-button",
        )!;
    // Users who may not create channels browse them at once.
    expect(add_button().getAttribute("href")).toBe("#channels/all");
    expect(add_button().getAttribute("aria-label")).toBe("Browse channels");
    set_state((draft) => {
        draft.user_groups[14] = make_user_group({id: 14, name: "role:members", members: [11]});
    });
    expect(add_button().getAttribute("href")).toBeNull();
    expect(add_button().getAttribute("aria-label")).toBe("Browse or create channels");
    add_button().click();
    flush();
    expect(open_popover()?.kind).toBe("add_channels");
});

function blur_focus(): void {
    if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
    }
}

it("focuses the left sidebar filter, or a zoomed-in filter, with q", () => {
    // jsdom does not lay out; the sidebar's fields are on screen.
    const get_client_rects = vi
        .spyOn(HTMLElement.prototype, "getClientRects")
        .mockReturnValue(document.createElement("div").getClientRects());
    const {container} = render_sidebar({kind: "channel", channel_id: 9}, state_with_many_dms());
    const press_q = (): void => {
        window.dispatchEvent(new KeyboardEvent("keydown", {key: "q", code: "KeyQ"}));
        flush();
    };
    // Off screen, the key is left alone.
    press_q();
    expect(document.activeElement).toBe(document.body);

    const on_screen: DOMRectList = Object.assign([new DOMRect(0, 0, 100, 20)], {
        item: () => null,
    });
    get_client_rects.mockReturnValue(on_screen);
    press_q();
    expect(document.activeElement).toBe(container.querySelector(".left-sidebar-filter-input"));

    container.querySelector<HTMLButtonElement>(".left-sidebar-more-dms")!.click();
    flush();
    blur_focus();
    press_q();
    expect(document.activeElement).toBe(container.querySelector(".left-sidebar-dm-filter-input"));
    container.querySelector<HTMLButtonElement>(".left-sidebar-zoom-back")!.click();
    flush();

    blur_focus();
    container
        .querySelector<HTMLButtonElement>(
            ":scope .channel-item.is-active > .channel-search-topics-button",
        )
        ?.click();
    flush();
    blur_focus();
    press_q();
    expect(document.activeElement).toBe(
        container.querySelector(".left-sidebar-topic-filter-input"),
    );
    get_client_rects.mockRestore();
});

describe("a click on a channel", () => {
    afterEach(() => {
        window.location.hash = "";
    });

    function click_channel(
        container: HTMLElement,
        name: string,
        init: MouseEventInit = {},
    ): boolean {
        const row = channel_rows(container).find((channel) => row_text(channel).name === name);
        expect(row).toBeDefined();
        return row!.dispatchEvent(
            new MouseEvent("click", {bubbles: true, cancelable: true, ...init}),
        );
    }

    function with_default_view(value: WebChannelDefaultView): AppState {
        const state = make_state();
        state.user_settings.web_channel_default_view = value;
        return state;
    }

    // The channel's tooltip and its key.
    function name_tooltip(container: HTMLElement): (string | undefined)[] {
        const row = channel_rows(container).find((row) => row.dataset["channelId"] === "9")!;
        const {tooltip, tooltipHotkey} = row.querySelector<HTMLElement>(".row-name")!.dataset;
        return [tooltip, tooltipHotkey];
    }

    it("opens the top topic, and from it the channel feed", async () => {
        const {container, set_narrow} = render_sidebar({kind: "combined_feed"});
        expect(name_tooltip(container)).toEqual(["Denmark", undefined]);
        click_channel(container, "Denmark");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
        });
        set_narrow({kind: "topic", channel_id: 9, topic: "lunch"});
        expect(name_tooltip(container)).toEqual(["Go to channel feed", "S"]);
        click_channel(container, "Denmark");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark");
        });
    });

    it("follows the user's setting live", async () => {
        const {container, set_state} = render_sidebar(
            {kind: "combined_feed"},
            with_default_view("channel_feed"),
        );
        click_channel(container, "Denmark");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark");
        });
        set_state((draft) => {
            draft.user_settings.web_channel_default_view = "top_topic";
        });
        click_channel(container, "Denmark");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
        });
    });

    it("opens the channel's list of topics when the setting says so", async () => {
        const {container} = render_sidebar(
            {kind: "topic", channel_id: 9, topic: "lunch"},
            with_default_view("list_of_topics"),
        );
        expect(name_tooltip(container)).toEqual(["Go to list of topics", "Y"]);
        // Also where the browser opens the link itself.
        const row = channel_rows(container).find((row) => row.dataset["channelId"] === "9")!;
        expect(row.getAttribute("href")).toBe("#topics/channel/9-Denmark");
        click_channel(container, "Denmark");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#topics/channel/9-Denmark");
        });
    });

    it("keeps modified clicks for the browser", async () => {
        const {container} = render_sidebar({kind: "combined_feed"});
        const prevented: boolean[] = [];
        // Records whether the sidebar took the click, and keeps the
        // test environment from following the link.
        container.addEventListener("click", (event) => {
            prevented.push(event.defaultPrevented);
            event.preventDefault();
        });
        click_channel(container, "Denmark", {metaKey: true});
        click_channel(container, "Denmark", {ctrlKey: true});
        click_channel(container, "Denmark", {shiftKey: true});
        expect(prevented).toEqual([false, false, false]);
        await Promise.resolve();
        expect(window.location.hash).toBe("");
        click_channel(container, "Denmark");
        expect(prevented).toEqual([false, false, false, true]);
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
        });
    });

    it("fetches the topics of a channel without known topics", async () => {
        const state = make_state();
        state.user_settings.web_channel_default_view = "top_unread_topic";
        const app: ReturnType<typeof render_with_app> = render_with_app(
            () => <LeftSidebar narrow={{kind: "combined_feed"}} hash="" />,
            {
                state,
                actions: {
                    async refresh_topics(channel_id) {
                        await Promise.resolve();
                        app.update((draft) => {
                            draft.topics[channel_id] = [
                                {topic: "lunch", max_message_id: 50},
                                {topic: "secrets", max_message_id: 40},
                            ];
                        });
                    },
                },
            },
        );
        dispose = app.dispose;
        click_channel(app.container, "core team");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/11-core-team/topic/secrets");
        });
    });

    it("opens a channel's feed when its topics fail to load", async () => {
        const app = render_with_app(
            () => <LeftSidebar narrow={{kind: "combined_feed"}} hash="" />,
            {
                state: make_state(),
                actions: {
                    async refresh_topics() {
                        await Promise.reject(new Error("offline"));
                    },
                },
            },
        );
        dispose = app.dispose;
        click_channel(app.container, "core team");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/11-core-team");
        });
    });

    it("clears the filter and opens a collapsed section", async () => {
        const {container} = render_sidebar({kind: "channel", channel_id: 9});
        section_toggle(container, "Other").click();
        flush();
        expect(section_toggle(container, "Other").getAttribute("aria-expanded")).toBe("false");
        const input = filter(container, "den");
        click_channel(container, "Denmark");
        flush();
        expect(input.value).toBe("");
        expect(section_toggle(container, "Other").getAttribute("aria-expanded")).toBe("true");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
        });
    });
});

it("clears the filter with its button", () => {
    const {container} = render_sidebar(undefined);
    const clear_button = (): HTMLButtonElement | null =>
        container.querySelector(".left-sidebar-filter-clear");
    expect(clear_button()).toBeNull();
    const input = filter(container, "design");
    clear_button()!.click();
    flush();
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
    expect(clear_button()).toBeNull();
});

it("clears the direct messages' filter with its button", () => {
    const {container} = render_sidebar(undefined, state_with_many_dms());
    container.querySelector<HTMLButtonElement>(".left-sidebar-more-dms")!.click();
    flush();
    const all_names = dm_names(container);
    const input = container.querySelector<HTMLInputElement>(".left-sidebar-dm-filter-input")!;
    input.value = "nobody";
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
    expect(dm_names(container)).toEqual([]);
    container.querySelector<HTMLButtonElement>(".left-sidebar-filter-clear")!.click();
    flush();
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
    expect(dm_names(container)).toEqual(all_names);
});

describe("the filter's arrow keys", () => {
    beforeEach(() => {
        window.location.hash = "";
    });

    function press(target: HTMLElement, key: string, options: KeyboardEventInit = {}): boolean {
        const event = new KeyboardEvent("keydown", {
            key,
            bubbles: true,
            cancelable: true,
            ...options,
        });
        target.dispatchEvent(event);
        flush();
        return event.defaultPrevented;
    }

    function cursor_name(container: HTMLElement): string | undefined {
        const rows = container.querySelectorAll("[data-row-cursor]");
        expect(rows.length).toBeLessThanOrEqual(1);
        return (
            rows[0]?.querySelector(".row-name, .topic-name, .left-sidebar-title")?.textContent ??
            undefined
        );
    }

    it("move through the rows and headings that match", () => {
        const {container} = render_sidebar(undefined);
        const input = container.querySelector<HTMLInputElement>(".left-sidebar-filter-input")!;
        input.focus();
        flush();
        expect(cursor_name(container)).toBeUndefined();
        filter(container, "de");
        // It starts on a row rather than on a heading.
        const first = cursor_name(container);
        expect(first).toBeDefined();
        const shown = [
            ...container.querySelectorAll(".left-sidebar-row, .left-sidebar-section-toggle"),
        ].map((row) => row.querySelector(".row-name, .left-sidebar-title")!.textContent);
        press(input, "ArrowUp");
        expect(cursor_name(container)).toBe(shown[shown.indexOf(first!) - 1]);
        const from_first = shown.slice(shown.indexOf(first!));
        for (const name of from_first) {
            press(input, "ArrowDown");
            expect(cursor_name(container)).toBe(name);
        }
        // It stays on the last one.
        press(input, "ArrowDown");
        expect(cursor_name(container)).toBe(shown.at(-1));

        input.blur();
        flush();
        expect(cursor_name(container)).toBeUndefined();
    });

    it("open a row with Enter, which clears the filter", async () => {
        const {container} = render_sidebar(undefined);
        const input = container.querySelector<HTMLInputElement>(".left-sidebar-filter-input")!;
        input.focus();
        filter(container, "hamlet");
        press(input, "Enter");
        await vi.waitFor(() => {
            expect(window.location.hash).toContain("#narrow/dm/8");
        });
        flush();
        expect(input.value).toBe("");
        expect(document.activeElement).not.toBe(input);
    });

    it("show the muted channels with Enter, and stay in the filter", () => {
        const {container} = render_sidebar(undefined);
        const input = container.querySelector<HTMLInputElement>(".left-sidebar-filter-input")!;
        input.focus();
        flush();
        const toggle = hidden_channels_toggle(container)!;
        for (let i = 0; i < 50 && !toggle.hasAttribute("data-row-cursor"); i += 1) {
            press(input, "ArrowDown");
        }
        press(input, "Enter");
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        expect(document.activeElement).toBe(input);
    });

    it("move through topics only in a search of all topics", () => {
        const {container} = render_sidebar(undefined);
        const input = container.querySelector<HTMLInputElement>(".left-sidebar-filter-input")!;
        input.focus();
        // Nothing else matches, so Enter searches the topics.
        filter(container, "play");
        expect(cursor_name(container)).toBe("Search all topics for ‘play’");
        press(input, "Enter");
        expect(input.value).toBe("topic: play");
        expect(document.activeElement).toBe(input);
        expect(cursor_name(container)).toBe("plays");
        press(input, "ArrowUp");
        expect(cursor_name(container)).toBe("Channels");
    });

    it("show the cursor on the first press, and Tab goes to its row", () => {
        const {container} = render_sidebar(undefined);
        const input = container.querySelector<HTMLInputElement>(".left-sidebar-filter-input")!;
        input.focus();
        flush();
        expect(press(input, "Tab")).toBe(false);
        const scroll_into_view = vi.fn();
        Element.prototype.scrollIntoView = scroll_into_view;
        press(input, "ArrowDown");
        const row = container.querySelector<HTMLElement>("[data-row-cursor]");
        expect(row).toBe(view_rows(container)[0]);
        expect(scroll_into_view).toHaveBeenLastCalledWith({block: "center"});
        expect(press(input, "Tab", {shiftKey: true})).toBe(false);
        expect(press(input, "Tab")).toBe(true);
        expect(document.activeElement).toBe(row);
        expect(cursor_name(container)).toBeUndefined();

        // From there, the arrow keys move the focus.
        press(row!, "ArrowDown");
        expect(document.activeElement).toBe(view_rows(container)[1]);
        press(view_rows(container)[1]!, "ArrowUp");
        press(view_rows(container)[0]!, "ArrowUp");
        expect(document.activeElement).toBe(section_toggle(container, "Views"));
    });

    it("move through a zoomed-in channel's topics", async () => {
        const {container} = render_sidebar({kind: "channel", channel_id: 9}, eight_topics());
        show_all_topics_row(container)!.click();
        flush();
        const input = container.querySelector<HTMLInputElement>(
            ".left-sidebar-topic-filter-input",
        )!;
        input.focus();
        flush();
        const names = topic_names(container);
        press(input, "ArrowDown");
        expect(cursor_name(container)).toBe(names[0]);
        press(input, "ArrowDown");
        expect(cursor_name(container)).toBe(names[1]);
        press(input, "Enter");
        await vi.waitFor(() => {
            expect(window.location.hash).toContain(`/topic/${names[1]!.replaceAll(" ", ".20")}`);
        });
    });
});

it("shows spectators the public views and channels, and offers to log in", () => {
    const app_state = make_state();
    app_state.is_spectator = true;
    const {container} = render_sidebar({kind: "combined_feed"}, app_state);
    expect(view_rows(container).map((row) => row_text(row).name)).toEqual([
        "Recent conversations",
        "Combined feed",
    ]);
    expect(channel_rows(container).length).toBeGreaterThan(0);
    expect(container.querySelector(".dm-row")).toBeNull();
    expect(container.querySelector("a[href^='#channels']")).toBeNull();
    const log_in = container.querySelector<HTMLButtonElement>(".left-sidebar-log-in")!;
    expect(log_in.textContent).toBe("Log in to browse more");
});
