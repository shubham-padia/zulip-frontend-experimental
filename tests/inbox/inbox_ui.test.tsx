import {flush} from "solid-js";
import {afterEach, beforeAll, describe, expect, it, vi} from "vitest";

import {INBOX_COLLAPSED_KEY, INBOX_FILTER_KEY, InboxView} from "../../src/inbox/inbox_ui.tsx";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import type {AppState} from "../../src/state/types.ts";
import {add_unread, remove_unread} from "../../src/state/unread.ts";
import {view_reply_target} from "../../src/views/reply_target.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_user} from "../fixtures/example_user.ts";
import {hover_tooltip} from "../fixtures/hover.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeAll(() => {
    stub_popover_api();
    // jsdom does not lay out, so it has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    localStorage.clear();
});

function make_state(): AppState {
    return make_app_state({
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago"}),
        },
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark", color: "#76ce90"}),
            10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
            12: make_channel({stream_id: 12, name: "Scotland", pin_to_top: true}),
        },
        unread_message_ids: {1: true, 2: true, 3: true, 4: true, 5: true},
        unread_channel_messages: {
            1: {stream_id: 9, topic: "lunch"},
            2: {stream_id: 9, topic: "lunch"},
            3: {stream_id: 10, topic: "plays"},
            4: {stream_id: 12, topic: "castle"},
        },
        unread_direct_messages: {5: "8"},
        unread_mention_ids: {2: true},
        user_topics: {9: {lunch: "followed"}},
    });
}

function render_inbox(state = make_state()): RenderedApp {
    rendered = render_with_app(() => <InboxView />, {state});
    return rendered;
}

function texts(container: HTMLElement, selector: string): string[] {
    return [...container.querySelectorAll(selector)].map((element) => element.textContent);
}

function input(element: HTMLInputElement, value: string): void {
    element.value = value;
    element.dispatchEvent(new Event("input", {bubbles: true}));
    flush();
}

function press(target: Element, key: string, init: KeyboardEventInit = {}): void {
    target.dispatchEvent(
        new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init}),
    );
    flush();
}

describe("InboxView", () => {
    it("shows direct messages, then channels in folders", () => {
        const {container} = render_inbox();
        expect(texts(container, ".inbox-group-name")).toEqual([
            "Direct messages",
            "Scotland",
            "Denmark",
        ]);
        expect(texts(container, ".inbox-folder-name")).toEqual([
            "Pinned channels",
            "Other channels",
        ]);
        expect(texts(container, ".inbox-row-name")).toEqual(["King Hamlet", "castle", "lunch"]);
        const lunch = container.querySelector<HTMLElement>("[data-topic='lunch']")!;
        expect(lunch.querySelector("a")!.getAttribute("href")).toBe(
            "#narrow/channel/9-Denmark/topic/lunch/with/2",
        );
        expect(lunch.querySelector(".view-unread-count")!.textContent).toBe("2");
        expect(lunch.querySelector(".view-unread-mention")).not.toBeNull();
        expect(lunch.querySelector(".zulip-icon-follow")).not.toBeNull();
        const denmark = container.querySelectorAll<HTMLElement>(".inbox-channel-group")[1]!;
        expect(denmark.style.getPropertyValue("--color-inbox-channel")).toBe("#42c071");
        expect(
            denmark.querySelector(":scope .inbox-group-header .view-unread-count")!.textContent,
        ).toBe("2");
        expect(container.querySelector(":scope .inbox-dm-group a")!.getAttribute("href")).toBe(
            "#narrow/dm/8-King-Hamlet",
        );
    });

    it("names the only folder Channels", () => {
        const state = make_state();
        state.channels[12]!.pin_to_top = false;
        const {container} = render_inbox(state);
        expect(texts(container, ".inbox-folder-name")).toEqual(["Channels"]);
    });

    it("shows channel folders, folds them, and follows the setting live", () => {
        const state = make_state();
        state.channel_folders = {1: {id: 1, name: "Engineering", order: 1, is_archived: false}};
        state.channels[9]!.folder_id = 1;
        const {container, update} = render_inbox(state);
        expect(texts(container, ".inbox-folder-name")).toEqual(["Pinned channels", "Engineering"]);
        const toggle = [
            ...container.querySelectorAll<HTMLButtonElement>(".inbox-folder-toggle"),
        ].find((button) => button.textContent === "Engineering")!;
        // As the web app, its count shows only while it is collapsed.
        const header = toggle.closest(".inbox-folder-header")!;
        expect(header.querySelector(".view-unread-count")).toBeNull();
        toggle.click();
        flush();
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
        expect(header.querySelector(".view-unread-count")!.textContent).toBe("2");
        expect(JSON.parse(localStorage.getItem(INBOX_COLLAPSED_KEY)!)).toEqual([
            "inbox-channel-folder-header-1",
        ]);

        update((draft) => {
            draft.channel_folders[1]!.name = "Eng";
        });
        expect(texts(container, ".inbox-folder-name")).toEqual(["Pinned channels", "Eng"]);
        update((draft) => {
            draft.settings_data = {user_settings: {web_inbox_show_channel_folders: false}};
        });
        expect(texts(container, ".inbox-folder-name")).toEqual([
            "Pinned channels",
            "Other channels",
        ]);
    });

    it("folds sections, and remembers them", () => {
        const {container, dispose} = render_inbox();
        const toggle = container.querySelector<HTMLButtonElement>(
            ":scope .inbox-channel-group .inbox-group-toggle",
        )!;
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        toggle.click();
        flush();
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
        const fold = document.querySelector(`#${toggle.getAttribute("aria-controls")}`)!;
        expect(fold.classList.contains("inbox-fold-collapsed")).toBe(true);
        expect(fold.firstElementChild!.hasAttribute("inert")).toBe(true);
        expect(JSON.parse(localStorage.getItem(INBOX_COLLAPSED_KEY)!)).toEqual([
            "inbox-stream-header-12",
        ]);
        dispose();
        rendered = undefined;

        const again = render_inbox();
        expect(
            again.container
                .querySelector(":scope .inbox-channel-group .inbox-group-toggle")!
                .getAttribute("aria-expanded"),
        ).toBe("false");
        again.container.querySelector<HTMLButtonElement>(".inbox-folder-toggle")!.click();
        flush();
        expect(JSON.parse(localStorage.getItem(INBOX_COLLAPSED_KEY)!)).toEqual([
            "inbox-stream-header-12",
            "inbox-channels-pinned-folder-header",
        ]);
    });

    it("says in a tooltip what a click on a heading folds", () => {
        vi.useFakeTimers();
        try {
            const {container} = render_inbox();
            const tooltip = (selector: string): string | undefined =>
                hover_tooltip(container.querySelector(selector)!, 750);
            expect(tooltip(":scope .inbox-dm-group .inbox-group-toggle")).toBe(
                "Collapse direct messages",
            );
            expect(tooltip(".inbox-folder-toggle")).toBe("Collapse channel folder");
            const channel = container.querySelector<HTMLElement>(
                ":scope .inbox-channel-group .inbox-group-toggle",
            )!;
            expect(hover_tooltip(channel, 750)).toBe("Collapse channel");
            channel.click();
            flush();
            expect(hover_tooltip(channel, 750)).toBe("Expand channel");
        } finally {
            vi.useRealTimers();
        }
    });

    it("says when every section is folded, and shows all", () => {
        // Verona's topics are hidden by the filter, so its section
        // stays folded.
        localStorage.setItem(
            INBOX_COLLAPSED_KEY,
            JSON.stringify([
                "inbox-dm-header",
                "inbox-stream-header-12",
                "inbox-stream-header-10",
                "inbox-channels-no-folder-header",
            ]),
        );
        const {container} = render_inbox();
        const note = (): HTMLElement | null => container.querySelector(".inbox-collapsed-note");
        expect(note()!.textContent).toBe(
            "All unread conversations are hidden. Click on a section, folder, or channel to expand it.Show all",
        );
        // A channel unfolded in a folded folder shows nothing.
        const denmark = container.querySelectorAll<HTMLButtonElement>(
            ":scope .inbox-channel-group .inbox-group-toggle",
        )[1]!;
        expect(denmark.textContent).toBe("Denmark");
        expect(denmark.getAttribute("aria-expanded")).toBe("true");
        container.querySelector<HTMLButtonElement>(".inbox-expand-all-button")!.click();
        flush();
        expect(note()).toBeNull();
        expect(texts(container, "[aria-controls][aria-expanded='false']")).toEqual([]);
        expect(JSON.parse(localStorage.getItem(INBOX_COLLAPSED_KEY)!)).toEqual([
            "inbox-stream-header-10",
        ]);
        // Folding the direct messages alone leaves channels shown.
        container
            .querySelector<HTMLButtonElement>(":scope .inbox-dm-group .inbox-group-toggle")!
            .click();
        flush();
        expect(note()).toBeNull();
    });

    it("changes the topics filter from its menu, and remembers it", () => {
        const {container} = render_inbox();
        const open_menu = (): HTMLElement => {
            container.querySelector<HTMLElement>(".topics-filter-button")!.click();
            flush();
            return container.querySelector<HTMLElement>(".view-menu")!;
        };
        const menu = open_menu();
        expect(document.activeElement?.textContent).toContain("Standard view");
        const items = [...menu.querySelectorAll<HTMLButtonElement>(".popover-choice")];
        press(document.activeElement!, "ArrowDown");
        expect(document.activeElement).toBe(items[2]);
        press(document.activeElement!, "ArrowDown");
        expect(document.activeElement).toBe(items[0]);
        items[2]!.click();
        flush();
        expect(menu.isConnected).toBe(false);
        expect(container.querySelector(".topics-filter-button")!.textContent).toBe("All topics");
        expect(texts(container, ".inbox-group-name")).toEqual([
            "Direct messages",
            "Scotland",
            "Denmark",
            "Verona",
        ]);
        expect(JSON.parse(localStorage.getItem(INBOX_FILTER_KEY)!)).toBe("all_topics");

        open_menu().querySelector<HTMLButtonElement>(".popover-choice")!.click();
        flush();
        // As in the web app, direct messages stay.
        expect(texts(container, ".inbox-row-name")).toEqual(["King Hamlet", "lunch"]);
        expect(texts(container, ".inbox-group-name")).toEqual(["Direct messages", "Denmark"]);
    });

    it("shows a figure for a direct message, or several for a group", () => {
        const state = make_state();
        state.unread_message_ids = {...state.unread_message_ids, 6: true, 7: true};
        state.unread_direct_messages = {5: "8", 6: "8,11,12", 7: "11"};
        state.muted_user_ids = {11: true};
        const {container} = render_inbox(state);
        const rows = container.querySelectorAll(":scope .inbox-dm-group .inbox-row");
        expect([...rows].map((row) => row.querySelector(".inbox-dm-icon")!.classList[1])).toEqual([
            "zulip-icon-user",
            "zulip-icon-user-list",
            "zulip-icon-user",
        ]);
    });

    it("unmutes a muted channel from its header", () => {
        localStorage.setItem(INBOX_FILTER_KEY, JSON.stringify("all_topics"));
        const {container, actions} = render_inbox();
        const buttons = container.querySelectorAll<HTMLButtonElement>(
            ":scope .inbox-unmute-channel-button",
        );
        expect(buttons).toHaveLength(1);
        expect(buttons[0]!.closest(".inbox-channel-group")!.textContent).toContain("Verona");
        buttons[0]!.click();
        flush();
        expect(actions.calls).toEqual([
            ["set_subscription_property", 10, {property: "is_muted", value: false}],
        ]);
    });

    it("marks an archived channel, whose topics have no visibility button", () => {
        const state = make_state();
        state.archived_channels = {
            13: make_channel({stream_id: 13, name: "Elsinore", is_archived: true}),
        };
        state.unread_channel_messages[1] = {stream_id: 13, topic: "ghost"};
        const {container} = render_inbox(state);
        const header = container.querySelector(":scope [data-reply-channel-id='13']")!;
        expect(header.querySelector(".inbox-group-archived")?.textContent).toBe("(archived)");
        const row = container.querySelector(":scope [data-topic='ghost']")!;
        expect(
            row.querySelector(".visibility-policy-button:not(.view-topic-menu-button)"),
        ).toBeNull();
        expect(row.querySelector(".view-topic-menu-button")).not.toBeNull();
        expect(container.querySelectorAll(":scope .inbox-group-archived")).toHaveLength(1);
    });

    it("opens a topic's menu from its ellipsis", () => {
        const {container} = render_inbox();
        const topic_button = container.querySelector<HTMLButtonElement>(
            ":scope [data-topic='castle'] .view-topic-menu-button",
        )!;
        expect(topic_button.getAttribute("aria-label")).toBe("Topic actions");
        topic_button.click();
        flush();
        expect(open_popover()).toMatchObject({
            kind: "topic",
            channel_id: 12,
            topic: "castle",
            anchor: topic_button,
        });
        expect(
            container.querySelector(":scope .inbox-group-header .view-topic-menu-button"),
        ).toBeNull();
        expect(
            container.querySelector(":scope .inbox-dm-group .view-topic-menu-button"),
        ).toBeNull();
        close_popover();
    });

    it("searches conversations", () => {
        const {container} = render_inbox();
        const search = container.querySelector<HTMLInputElement>(".filter-field-input")!;
        input(search, "den lun");
        expect(texts(container, ".inbox-row-name")).toEqual(["lunch"]);
        input(search, "nothing");
        expect(container.querySelector(".empty-state")!.textContent).toBe(
            "No conversations match your filters.",
        );
        container.querySelector<HTMLButtonElement>(".filter-field-clear")!.click();
        flush();
        expect(search.value).toBe("");
        expect(texts(container, ".inbox-row-name")).toHaveLength(3);
    });

    it("says when there is nothing unread", () => {
        const {container} = render_inbox(make_app_state());
        expect(container.querySelector(".empty-state-title")!.textContent).toBe(
            "There are no unread messages in your inbox.",
        );
        expect(container.querySelector(".empty-state-description")!.textContent).toBe(
            "You might be interested in recent conversations.",
        );
        expect(
            container.querySelector(":scope .empty-state a.text-link")!.getAttribute("href"),
        ).toBe("#recent");
    });

    it("offers the standard view when no followed topic is unread", () => {
        localStorage.setItem(INBOX_FILTER_KEY, JSON.stringify("followed_topics"));
        const state = make_state();
        state.user_topics = {};
        state.unread_direct_messages = {};
        const {container} = render_inbox(state);
        expect(container.querySelector(".empty-state-description")!.textContent).toBe(
            "You can include topics you don't follow or view recent conversations.",
        );
        expect(
            container.querySelector(":scope .empty-state a.text-link")!.getAttribute("href"),
        ).toBe("#recent");
        container.querySelector<HTMLButtonElement>(":scope .empty-state button.text-link")!.click();
        flush();
        expect(texts(container, ".inbox-row-name")).toEqual(["castle", "lunch"]);
    });

    it("marks a conversation or channel as read", () => {
        const {container, actions} = render_inbox();
        container
            .querySelector<HTMLButtonElement>(":scope [data-topic='lunch'] .view-unread-count")!
            .click();
        flush();
        container
            .querySelector<HTMLButtonElement>(
                ":scope .inbox-dm-group .inbox-row .view-unread-count",
            )!
            .click();
        flush();
        container
            .querySelector<HTMLButtonElement>(
                ":scope .inbox-channel-group .inbox-group-header .view-unread-count",
            )!
            .click();
        flush();
        expect(actions.calls).toEqual([
            ["mark_narrow_as_read", {kind: "topic", channel_id: 9, topic: "lunch"}],
            ["mark_narrow_as_read", {kind: "dm", user_ids: [8]}],
            ["mark_narrow_as_read", {kind: "channel", channel_id: 12}],
        ]);
    });

    it("sets a topic's visibility from its menu and with Shift+M", () => {
        const {container, actions} = render_inbox();
        const row = container.querySelector<HTMLElement>("[data-topic='castle']")!;
        row.querySelector<HTMLElement>(".visibility-policy-button")!.click();
        flush();
        const menu = row.querySelector<HTMLElement>(".view-menu")!;
        // Unmuting is only for muted channels.
        expect(texts(menu, ".popover-choice-label")).toEqual(["Follow", "Default", "Mute"]);
        menu.querySelector<HTMLButtonElement>(".popover-choice")!.click();
        flush();
        row.querySelector<HTMLElement>("a")!.focus();
        press(document.activeElement!, "M", {shiftKey: true});
        expect(actions.calls).toEqual([
            ["set_topic_visibility_policy", 12, "castle", "followed"],
            ["set_topic_visibility_policy", 12, "castle", "muted"],
        ]);
    });

    it("goes to a topic's channel's list of topics with y", () => {
        const {container} = render_inbox();
        const direct_message = container.querySelector<HTMLElement>(":scope .inbox-dm-group a")!;
        press(direct_message, "y");
        expect(window.location.hash).toBe("");
        press(container.querySelector(":scope [data-topic='castle'] a")!, "y");
        expect(window.location.hash).toBe("#topics/channel/12-Scotland");
        window.location.hash = "";
    });

    it("moves with the arrow keys", () => {
        const {container} = render_inbox();
        const search = container.querySelector<HTMLInputElement>(".filter-field-input")!;
        search.focus();
        press(search, "ArrowDown");
        expect(document.activeElement!.textContent).toContain("Direct messages");
        press(document.activeElement!, "ArrowDown");
        expect(document.activeElement!.textContent).toBe("King Hamlet");
        press(document.activeElement!, "ArrowRight");
        expect(document.activeElement!.classList.contains("view-unread-count")).toBe(true);
        // The folder's header has one column.
        press(document.activeElement!, "j");
        expect(document.activeElement!.classList.contains("inbox-folder-toggle")).toBe(true);
        press(document.activeElement!, "ArrowUp");
        press(document.activeElement!, "ArrowUp");
        // As in the web app, up from the first row goes to the filter.
        press(document.activeElement!, "ArrowUp");
        expect(document.activeElement).toBe(container.querySelector(".topics-filter-button"));
    });

    it("sets the compose box's reply target from the focused row", () => {
        const {container, state, dispose} = render_inbox();
        const target = view_reply_target(state);
        press(container.querySelector(".filter-field-input")!, "ArrowDown");
        // The direct messages header has no conversation.
        expect(target.current()).toBeUndefined();
        press(document.activeElement!, "ArrowDown");
        expect(target.current()).toEqual({kind: "dm", user_ids: [8]});
        expect(target.message_id()).toBe(5);
        container.querySelector<HTMLElement>(":scope [data-topic='castle'] a")!.focus();
        expect(target.current()).toEqual({kind: "topic", channel_id: 12, topic: "castle"});
        // As in the web app, a topic row has no message for Shift+R.
        expect(target.message_id()).toBeUndefined();
        container
            .querySelector<HTMLElement>(":scope .inbox-channel-group .inbox-group-toggle")!
            .focus();
        expect(target.current()).toEqual({kind: "channel", channel_id: 12});
        // Focus leaving the view keeps it, for the reply button.
        document.body.focus();
        expect(target.current()).toEqual({kind: "channel", channel_id: 12});
        container.querySelector<HTMLElement>(".filter-field-input")!.focus();
        expect(target.current()).toBeUndefined();
        container.querySelector<HTMLElement>(":scope [data-topic='castle'] a")!.focus();
        dispose();
        rendered = undefined;
        expect(target.current()).toBeUndefined();
    });

    it("moves the focus and the reply target when the focused row goes", async () => {
        const {container, state, update} = render_inbox();
        const target = view_reply_target(state);
        const link = (topic: string): HTMLElement =>
            container.querySelector<HTMLElement>(`:scope [data-topic='${CSS.escape(topic)}'] a`)!;
        link("castle").focus();
        const index = (): number =>
            [...container.querySelectorAll("[data-nav-row]")].indexOf(
                document.activeElement!.closest("[data-nav-row]")!,
            );
        const castle_index = index();
        update((draft) => {
            remove_unread(draft, 4);
        });
        flush();
        // The view moves the focus once the DOM changes.
        await Promise.resolve();
        // The row that took its place has the focus, and the target.
        expect(index()).toBe(castle_index);
        expect(document.activeElement).toBe(link("lunch"));
        expect(target.current()).toEqual({kind: "topic", channel_id: 9, topic: "lunch"});

        // With the focus outside the view, only the target moves.
        const outside = document.createElement("input");
        document.body.append(outside);
        outside.focus();
        update((draft) => {
            remove_unread(draft, 1);
            remove_unread(draft, 2);
        });
        flush();
        // The view moves the focus once the DOM changes.
        await Promise.resolve();
        expect(document.activeElement).toBe(outside);
        // The last row of the view now.
        expect(target.current()).toEqual({kind: "dm", user_ids: [8]});
        expect(target.message_id()).toBe(5);
        outside.remove();
    });

    it("starts at the first conversation when nothing has focus", () => {
        const {container} = render_inbox();
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }
        press(document.body, "ArrowDown");
        expect(document.activeElement).toBe(container.querySelector(".inbox-row-link"));
        expect(document.activeElement!.textContent).toContain("King Hamlet");
    });

    it("tabs into the first row when nothing has focus", () => {
        const {container} = render_inbox();
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }
        press(document.body, "Tab", {shiftKey: true});
        expect(document.activeElement).toBe(container.querySelector(".inbox-group-toggle"));

        // From a focused element, the browser moves the focus.
        const tab = new KeyboardEvent("keydown", {key: "Tab", bubbles: true, cancelable: true});
        document.activeElement!.dispatchEvent(tab);
        expect(tab.defaultPrevented).toBe(false);
    });

    it("updates live", () => {
        const {container, update} = render_inbox();
        update((draft) => {
            add_unread(draft, 6, {stream_id: 9, topic: "dinner"});
        });
        expect(texts(container, ".inbox-row-name")).toEqual([
            "King Hamlet",
            "castle",
            "dinner",
            "lunch",
        ]);
        const count = (): Element =>
            container.querySelectorAll(
                ":scope .inbox-channel-group .inbox-group-header .view-unread-count",
            )[1]!;
        expect(count().textContent).toBe("3");
        expect(count().classList.contains("view-unread-count-pop")).toBe(true);
        update((draft) => {
            remove_unread(draft, 4);
        });
        expect(texts(container, ".inbox-group-name")).toEqual(["Direct messages", "Denmark"]);
    });
});
