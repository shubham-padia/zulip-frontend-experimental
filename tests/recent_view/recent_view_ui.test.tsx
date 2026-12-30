import {Show, createSignal, flush} from "solid-js";
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from "vitest";

import {compose_controller} from "../../src/compose/compose_state.ts";
import {format_full_time} from "../../src/message_feed/time_format.ts";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover, open_popover, toggle_popover} from "../../src/popovers/popover_state.ts";
import {RECENT_VIEW_FILTERS_KEY, RecentView} from "../../src/recent_view/recent_view_ui.tsx";
import type {AppState} from "../../src/state/types.ts";
import {add_unread} from "../../src/state/unread.ts";
import {view_reply_target} from "../../src/views/reply_target.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_channel_folder} from "../fixtures/example_channel_folder.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeAll(() => {
    stub_popover_api();
    // jsdom does not lay out, so it has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
    // Most tests want direct messages too, which are off at first.
    localStorage.setItem(
        RECENT_VIEW_FILTERS_KEY,
        JSON.stringify({
            include_dms: true,
            unread: false,
            participated: false,
            topics: "unmuted_topics",
            folder: "any",
        }),
    );
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    localStorage.clear();
    vi.useRealTimers();
});

const now = 1_764_500_000;

function make_state(fields: Partial<AppState> = {}): AppState {
    return make_app_state({
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet", avatar_url: "/hamlet.png"}),
            11: make_user({user_id: 11, full_name: "Iago"}),
            12: make_user({user_id: 12, full_name: "Othello"}),
        },
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark", color: "#76ce90"}),
            10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
        },
        messages: {
            1: make_channel_message({
                id: 1,
                stream_id: 9,
                topic: "lunch",
                sender_id: 8,
                timestamp: now - 3600,
            }),
            2: make_channel_message({
                id: 2,
                stream_id: 9,
                topic: "lunch",
                sender_id: 11,
                timestamp: now - 600,
            }),
            3: make_channel_message({
                id: 3,
                stream_id: 10,
                topic: "plays",
                sender_id: 12,
                timestamp: now - 300,
            }),
            4: make_direct_message({
                id: 4,
                recipient_ids: [11, 12],
                sender_id: 12,
                timestamp: now - 60,
            }),
        },
        unread_message_ids: {2: true, 4: true},
        unread_channel_messages: {2: {stream_id: 9, topic: "lunch"}},
        unread_direct_messages: {4: "12"},
        unread_mention_ids: {2: true},
        recent_view_history: {status: "loaded", oldest_message_id: 1, found_oldest: false},
        ...fields,
    });
}

function render_recent(state = make_state()): RenderedApp {
    vi.useFakeTimers({now: now * 1000, toFake: ["Date", "setInterval", "clearInterval"]});
    rendered = render_with_app(() => <RecentView />, {state});
    return rendered;
}

function names(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".recent-conversation-name")].map(
        (element) => element.textContent,
    );
}

function click(element: Element | null): void {
    if (!(element instanceof HTMLElement)) {
        throw new TypeError("No element to click.");
    }
    element.click();
    flush();
}

function chip(container: HTMLElement, label: string): HTMLButtonElement {
    const found = [...container.querySelectorAll<HTMLButtonElement>(".filter-chip")].find(
        (button) => button.textContent === label,
    );
    if (found === undefined) {
        throw new Error(`No ${label} chip.`);
    }
    return found;
}

function press(target: Element, key: string, init: KeyboardEventInit = {}): void {
    target.dispatchEvent(
        new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init}),
    );
    flush();
}

describe("RecentView", () => {
    it("opens a participant's user card from their picture", () => {
        const {container} = render_recent();
        const avatar = container.querySelector<HTMLImageElement>("img.recent-avatar-user")!;
        click(avatar);
        expect(open_popover()).toMatchObject({kind: "user_card", user_id: 12, anchor: avatar});
        close_popover();
    });

    it("opens a conversation on a click in its cells, outside their controls", () => {
        window.location.hash = "";
        const {container} = render_recent();
        const [dm, lunch] = container.querySelectorAll<HTMLElement>(".recent-row");
        click(lunch!.querySelector(".view-unread-count"));
        expect(window.location.hash).toBe("");
        click(lunch!.querySelector(".recent-cell-conversation"));
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch/with/2");
        click(dm!.querySelector(".recent-dm-label"));
        expect(window.location.hash).toBe("#narrow/dm/12-Othello");
        window.location.hash = "";
        click(dm!.querySelector(".recent-cell-participants"));
        expect(window.location.hash).toBe("");
    });

    it("opens a topic's menu from its ellipsis", () => {
        const {container} = render_recent();
        const rows = container.querySelectorAll<HTMLElement>(".recent-row");
        // Direct messages have no menu.
        expect(rows[0]!.querySelector(".view-topic-menu-button")).toBeNull();
        const button = rows[1]!.querySelector<HTMLButtonElement>(".view-topic-menu-button")!;
        click(button);
        expect(open_popover()).toMatchObject({
            kind: "topic",
            channel_id: 9,
            topic: "lunch",
            anchor: button,
        });
        close_popover();
    });

    it("shows who a direct message is with in the place of a channel's icon", () => {
        const {container} = render_recent();
        const [dm, lunch] = container.querySelectorAll<HTMLElement>(".recent-row");
        const pictures = dm!.querySelector(":scope .recent-cell-channel .recent-dm-pictures")!;
        expect(pictures.querySelectorAll(".conversation-picture")).toHaveLength(1);
        expect(lunch!.querySelector(".recent-dm-pictures")).toBeNull();
        expect(
            lunch!.querySelector(":scope .recent-cell-channel .recent-channel-tile"),
        ).not.toBeNull();
    });

    it("has a header for each cell of a row", () => {
        const {container} = render_recent();
        const headers = container.querySelectorAll(":scope .recent-head [role='columnheader']");
        for (const row of container.querySelectorAll(".recent-row")) {
            expect(row.querySelectorAll("[role='cell']")).toHaveLength(headers.length);
        }
        // The topic's buttons are after the time.
        expect(headers[headers.length - 1]!.textContent).toBe("Topic actions");
        expect(
            container.querySelectorAll(":scope .recent-row [role='cell']:last-child button").length,
        ).toBeGreaterThan(1);
    });

    it("shows a spectator the standard conversations, with the filters off", () => {
        localStorage.setItem(RECENT_VIEW_FILTERS_KEY, JSON.stringify({filters: ["muted"]}));
        const {container} = render_recent(make_state({is_spectator: true}));
        expect(names(container)).toEqual(["lunch"]);
        const chips = [...container.querySelectorAll<HTMLButtonElement>(".filter-chip")];
        expect(chips.length).toBeGreaterThan(0);
        expect(chips.every((button) => button.disabled)).toBe(true);
        // They have no notifications to configure.
        expect(container.querySelector("[aria-label^='Notifications are based']")).toBeNull();
    });

    it("lists conversations, newest first", () => {
        const {container} = render_recent();
        // The muted channel is left out of the standard view.
        expect(names(container)).toEqual(["Othello", "lunch"]);
        const [dm, lunch] = container.querySelectorAll<HTMLElement>(".recent-row");
        expect(dm!.querySelector(".recent-channel-name")!.textContent).toBe("Direct messages");
        expect(dm!.querySelector(".recent-cell-time")!.textContent).toBe("Just now");
        expect(lunch!.classList.contains("recent-row-unread")).toBe(true);
        expect(lunch!.querySelector(".recent-channel-link")!.getAttribute("href")).toBe(
            "#narrow/channel/9-Denmark",
        );
        // As in the web app, the channel is no tab stop.
        expect(lunch!.querySelector(".recent-channel-link")!.getAttribute("tabindex")).toBe("-1");
        expect(lunch!.querySelector(".recent-conversation-link")!.getAttribute("href")).toBe(
            "#narrow/channel/9-Denmark/topic/lunch/with/2",
        );
        expect(lunch!.querySelector(".view-unread-count")!.textContent).toBe("1");
        expect(lunch!.querySelector(".view-unread-mention")).not.toBeNull();
        expect(lunch!.querySelector(".recent-cell-time")!.textContent).toBe("10 min ago");
        // On narrow screens, the channel shows in the conversation's
        // cell, out of the Tab order.
        const narrow_link = lunch!.querySelector(
            ":scope .recent-cell-conversation .recent-narrow-channel-link",
        )!;
        expect(narrow_link.getAttribute("href")).toBe("#narrow/channel/9-Denmark");
        expect(narrow_link.getAttribute("tabindex")).toBe("-1");
        expect(narrow_link.hasAttribute("data-nav-col")).toBe(false);
        // Names that may be cut off have tooltips.
        expect(lunch!.querySelector(".recent-channel-name")!.getAttribute("data-tooltip")).toBe(
            "Denmark",
        );
        expect(
            lunch!.querySelector(".recent-conversation-name")!.getAttribute("data-tooltip"),
        ).toBe("lunch");
        expect(dm!.querySelector(".recent-conversation-name")!.getAttribute("data-tooltip")).toBe(
            "Othello",
        );
        // The time opens the conversation at its last message.
        expect(lunch!.querySelector(".recent-time-link")!.getAttribute("href")).toBe(
            "#narrow/channel/9-Denmark/topic/lunch/near/2",
        );
        expect(dm!.querySelector(".recent-time-link")!.getAttribute("href")).toBe(
            "#narrow/dm/12-Othello/near/4",
        );
        expect(
            [...lunch!.querySelectorAll<HTMLImageElement>(".recent-avatar")].map((img) => img.alt),
        ).toEqual(["Iago", "King Hamlet"]);
        expect(lunch!.querySelector<HTMLImageElement>("img[alt='King Hamlet']")!.src).toContain(
            "/hamlet.png",
        );
        // With the time, as the oldest message may be from today.
        expect(container.querySelector(".recent-load-more-text")!.textContent).toBe(
            `Showing messages since ${format_full_time(now - 3600, false)}.`,
        );
    });

    it("shows a generic picture for a muted participant, live", () => {
        const app = render_recent();
        const lunch = (): HTMLElement =>
            app.container.querySelectorAll<HTMLElement>(".recent-row")[1]!;
        app.update((draft) => {
            draft.muted_users[8] = 1_764_000_000;
        });
        expect(lunch().querySelector("img[alt='King Hamlet']")).toBeNull();
        expect(
            lunch().querySelector(".recent-avatar.muted-sender-avatar")!.getAttribute("aria-label"),
        ).toBe("Muted user");
        app.update((draft) => {
            Reflect.deleteProperty(draft.muted_users, 8);
        });
        expect(lunch().querySelector("img[alt='King Hamlet']")).not.toBeNull();
    });

    it("offers to start a conversation when there is none", () => {
        const {state, container} = render_recent(
            make_state({
                messages: {},
                recent_view_history: {
                    status: "loaded",
                    oldest_message_id: undefined,
                    found_oldest: true,
                },
            }),
        );
        const requests: unknown[] = [];
        compose_controller(state).handle_requests((request) => {
            requests.push(request);
        });
        expect(container.querySelector(".centered-page")?.textContent).toContain(
            "No conversations.",
        );
        click(container.querySelector(":scope .centered-page button"));
        expect(requests).toEqual([
            {
                kind: "start",
                options: {
                    message_type: "channel",
                    trigger: "new_conversation",
                    keep_composebox_empty: true,
                },
            },
        ]);
    });

    it("loads the history when it is not loaded", () => {
        const {actions, container, update} = render_recent(
            make_state({
                messages: {},
                recent_view_history: {
                    status: "not_loaded",
                    oldest_message_id: undefined,
                    found_oldest: false,
                },
            }),
        );
        expect(actions.calls).toEqual([["load_recent_view_history"]]);
        expect(container.textContent).toContain("Loading…");
        expect(container.textContent).not.toContain("No conversations.");
        // The shape of some rows stands in for the first ones.
        expect(container.querySelector(".loading-placeholder")).not.toBeNull();

        // Nor does a view that failed to load say that it is empty.
        update((draft) => {
            draft.recent_view_history.status = "failed";
        });
        expect(container.querySelector(".loading-placeholder")).toBeNull();
        expect(container.querySelector(".centered-page")!.textContent).toContain(
            "Could not load conversations.",
        );
        expect(container.textContent).not.toContain("No conversations");
        click(container.querySelector(":scope .centered-page button"));
        expect(actions.calls.at(-1)).toEqual(["load_more_recent_view_history"]);
    });

    it("loads more history, and says when loading fails", () => {
        const {container, actions, update} = render_recent();
        click(container.querySelector(":scope .recent-load-more button"));
        expect(actions.calls).toEqual([["load_more_recent_view_history"]]);
        update((draft) => {
            draft.recent_view_history.status = "loading";
        });
        expect(container.querySelector(".recent-load-more")!.textContent).toBe("Loading…");
        update((draft) => {
            draft.recent_view_history.status = "failed";
        });
        expect(container.querySelector(".recent-load-more-text")!.textContent).toBe(
            "Could not load conversations.",
        );
        update((draft) => {
            draft.recent_view_history = {
                status: "loaded",
                oldest_message_id: 1,
                found_oldest: true,
            };
        });
        expect(container.querySelector(".recent-load-more")!.textContent).toBe("");
    });

    it("shows topics of archived channels without a visibility button", () => {
        const state = make_state();
        state.archived_channels = {9: {...state.channels[9]!, is_archived: true}};
        delete state.channels[9];
        const {container} = render_recent(state);
        const row = container.querySelector(".recent-row[data-topic='lunch']")!;
        expect(row.querySelector(".recent-channel-name")?.textContent).toBe("Denmark");
        // Only the topic's menu is left.
        expect(row.querySelectorAll(":scope .visibility-policy-button")).toHaveLength(1);
    });

    it("leaves direct messages out until the user includes them", () => {
        localStorage.clear();
        const {container} = render_recent();
        expect(chip(container, "Include DMs").getAttribute("aria-pressed")).toBe("false");
        expect(names(container)).toEqual(["lunch"]);
    });

    it("filters with the chips, and remembers them", () => {
        const {container} = render_recent();
        expect(chip(container, "Include DMs").getAttribute("aria-pressed")).toBe("true");
        click(chip(container, "Include DMs"));
        expect(chip(container, "Include DMs").getAttribute("aria-pressed")).toBe("false");
        expect(names(container)).toEqual(["lunch"]);
        click(chip(container, "Include DMs"));
        click(chip(container, "Participated"));
        expect(names(container)).toEqual(["lunch"]);
        click(chip(container, "Participated"));
        click(chip(container, "Unread"));
        expect(names(container)).toEqual(["Othello", "lunch"]);
        expect(JSON.parse(localStorage.getItem(RECENT_VIEW_FILTERS_KEY)!)).toEqual({
            include_dms: true,
            unread: true,
            participated: false,
            topics: "unmuted_topics",
            folder: "any",
        });
        rendered?.dispose();
        const again = render_recent();
        expect(chip(again.container, "Unread").getAttribute("aria-pressed")).toBe("true");
    });

    it("changes the topics filter", () => {
        const {container} = render_recent();
        click(container.querySelector(".topics-filter-button"));
        const menu = container.querySelector<HTMLElement>(".view-menu")!;
        click(menu.querySelectorAll(".popover-choice")[2]!);
        expect(names(container)).toEqual(["Othello", "plays", "lunch"]);
    });

    it("searches", () => {
        const {container} = render_recent();
        const search = container.querySelector<HTMLInputElement>(".filter-field-input")!;
        search.value = "lun den";
        search.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(names(container)).toEqual(["lunch"]);
        search.value = "zzz";
        search.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(container.querySelector(".centered-page-title")!.textContent).toBe(
            "No conversations match your filters.",
        );
        click(container.querySelector(":scope .centered-page button"));
        expect(search.value).toBe("");
        expect(names(container).length).toBeGreaterThan(1);
    });

    it("sorts by a column", () => {
        const {container} = render_recent();
        const headers = container.querySelectorAll<HTMLElement>("[role='columnheader']");
        expect(headers[3]!.getAttribute("aria-sort")).toBe("descending");
        click(headers[3]!.querySelector("button"));
        expect(headers[3]!.getAttribute("aria-sort")).toBe("ascending");
        expect(names(container)).toEqual(["lunch", "Othello"]);
        click(headers[1]!.querySelector("button"));
        expect(headers[1]!.getAttribute("aria-sort")).toBe("ascending");
        expect(headers[3]!.hasAttribute("aria-sort")).toBe(false);
        expect(names(container)).toEqual(["Othello", "lunch"]);
        // As in the web app, each column keeps its direction.
        click(headers[3]!.querySelector("button"));
        expect(headers[3]!.getAttribute("aria-sort")).toBe("ascending");
    });

    it("sorts by unread count while a listed conversation is unread", () => {
        const app = render_recent(
            make_state({
                messages: {
                    ...make_state().messages,
                    5: make_channel_message({id: 5, stream_id: 9, topic: "lunch", sender_id: 8}),
                },
                unread_message_ids: {2: true, 4: true, 5: true},
                unread_channel_messages: {
                    2: {stream_id: 9, topic: "lunch"},
                    5: {stream_id: 9, topic: "lunch"},
                },
            }),
        );
        const {container} = app;
        const unread_sort = (): HTMLButtonElement | null =>
            container.querySelector(".recent-unread-sort-button");
        expect(unread_sort()!.getAttribute("aria-label")).toBe("Sort by unread message count");
        expect(names(container)).toEqual(["lunch", "Othello"]);
        click(unread_sort());
        const conversation_header = container.querySelectorAll("[role='columnheader']")[1]!;
        // As the web app, the first click sorts ascending.
        expect(conversation_header.getAttribute("aria-sort")).toBe("ascending");
        expect(names(container)).toEqual(["Othello", "lunch"]);
        click(unread_sort());
        expect(conversation_header.getAttribute("aria-sort")).toBe("descending");
        expect(names(container)).toEqual(["lunch", "Othello"]);
        // With nothing unread, the sort goes away, back to time.
        app.update((draft) => {
            draft.unread_topic_counts = {};
            draft.unread_direct_message_counts = {};
        });
        expect(unread_sort()).toBeNull();
        const time_header = container.querySelectorAll("[role='columnheader']")[3]!;
        expect(time_header.getAttribute("aria-sort")).toBe("descending");
        expect(names(container)).toEqual(["lunch", "Othello"]);
    });

    it("filters by folder, when the user has folders, and remembers it", () => {
        const plain = render_recent();
        expect(plain.container.querySelector(".folder-filter-button")).toBeNull();
        plain.dispose();
        const state = make_state({
            channels: {
                9: make_channel({stream_id: 9, name: "Denmark", folder_id: 1}),
                10: make_channel({stream_id: 10, name: "Verona"}),
            },
            channel_folders: {1: make_channel_folder({id: 1, name: "Plays", order: 0})},
        });
        const {container} = render_recent(state);
        const button = (): HTMLElement => container.querySelector(".folder-filter-button")!;
        expect(button().getAttribute("aria-label")).toBe("Filter by folder");
        expect(button().dataset["tooltip"]).toBe("Filter by folder");
        const items = (): HTMLElement[] => [
            ...container.querySelectorAll<HTMLElement>(".popover-choice"),
        ];
        // The menu exists only while it is open.
        expect(items()).toEqual([]);
        click(button());
        expect(items().map((item) => item.textContent)).toEqual([
            "Any folder",
            "Uncategorized",
            "Plays",
        ]);
        expect(container.querySelector(".popover-choice-label-italic")!.textContent).toBe(
            "Any folder",
        );
        click(items()[2]!);
        expect(names(container)).toEqual(["lunch"]);
        expect(button().dataset["tooltip"]).toBe("Viewing channels in Plays");
        expect(button().classList.contains("folder-filter-button-active")).toBe(true);
        expect(JSON.parse(localStorage.getItem(RECENT_VIEW_FILTERS_KEY)!)).toMatchObject({
            folder: 1,
        });
        click(button());
        click(items()[1]!);
        expect(button().dataset["tooltip"]).toBe("Viewing uncategorized channels");
        expect(names(container)).toEqual(["plays"]);
        rendered?.dispose();
        const again = render_recent(state);
        expect(
            again.container.querySelector(".folder-filter-button")!.getAttribute("data-tooltip"),
        ).toBe("Viewing uncategorized channels");
    });

    it("marks as read and sets visibility", () => {
        const {container, actions} = render_recent();
        click(container.querySelector(":scope .recent-row .view-unread-count"));
        const lunch = container.querySelector<HTMLElement>("[data-topic='lunch']")!;
        click(lunch.querySelector(".visibility-policy-button"));
        const menu = lunch.querySelector<HTMLElement>(".view-menu")!;
        click(menu.querySelectorAll(".popover-choice")[2]!);
        lunch.querySelector<HTMLElement>(".recent-conversation-link")!.focus();
        press(document.activeElement!, "M", {shiftKey: true});
        expect(actions.calls).toEqual([
            ["mark_narrow_as_read", {kind: "dm", user_ids: [12]}],
            ["set_topic_visibility_policy", 9, "lunch", "muted"],
            ["set_topic_visibility_policy", 9, "lunch", "muted"],
        ]);
    });

    it("grays the unread count of muted topics only", () => {
        const app = render_recent();
        const is_gray = (): boolean =>
            app.container
                .querySelector(":scope [data-topic='lunch'] .view-unread-count")!
                .classList.contains("view-unread-count-muted");
        expect(is_gray()).toBe(false);
        // A followed topic counts in a muted channel, too.
        app.update((draft) => {
            draft.channels[9]!.is_muted = true;
            draft.user_topics = make_user_topics({9: {lunch: "followed"}});
        });
        expect(is_gray()).toBe(false);
    });

    it("goes to a topic's channel's list of topics with y", () => {
        const {container} = render_recent();
        press(
            container.querySelector(":scope [data-topic='lunch'] .recent-conversation-link")!,
            "y",
        );
        expect(window.location.hash).toBe("#topics/channel/9-Denmark");
        window.location.hash = "";
    });

    it("moves with the arrow keys", () => {
        const {container} = render_recent();
        chip(container, "Unread").focus();
        press(document.activeElement!, "ArrowLeft");
        expect(document.activeElement!.textContent).toBe("Include DMs");
        press(document.activeElement!, "ArrowDown");
        expect(document.activeElement!.textContent).toBe("Othello");
        press(document.activeElement!, "ArrowDown");
        expect(document.activeElement!.textContent).toBe("lunch");
        press(document.activeElement!, "ArrowLeft");
        expect(document.activeElement!.textContent).toBe("Denmark");
        // The direct message row has no channel link.
        press(document.activeElement!, "k");
        expect(document.activeElement!.textContent).toBe("Othello");
        press(document.activeElement!, "k");
        expect(document.activeElement).toBe(container.querySelector(".filter-field-input"));
    });

    it("goes back to the same row, search and sort", () => {
        vi.useFakeTimers({now: now * 1000, toFake: ["Date", "setInterval", "clearInterval"]});
        const [shown, set_shown] = createSignal(true);
        rendered = render_with_app(
            () => (
                <Show when={shown()}>
                    <RecentView />
                </Show>
            ),
            {state: make_state()},
        );
        const {container} = rendered;
        function leave_and_come_back(): void {
            set_shown(false);
            flush();
            expect(container.querySelector(".recent-view")).toBeNull();
            set_shown(true);
            flush();
        }
        // With nothing to go back to, the first row has the focus.
        leave_and_come_back();
        expect(document.activeElement?.closest(".recent-row")).toBe(
            container.querySelector(".recent-row"),
        );

        press(container.querySelector(".filter-field-input")!, "ArrowDown");
        press(document.activeElement!, "ArrowDown");
        press(document.activeElement!, "ArrowRight");
        const column = document.activeElement!.className;
        const view = container.querySelector(".recent-view")!;
        view.scrollTop = 40;
        view.dispatchEvent(new Event("scroll"));
        leave_and_come_back();
        expect(container.querySelector(".recent-view")!.scrollTop).toBe(40);
        expect(document.activeElement!.className).toBe(column);
        expect(document.activeElement!.closest("[data-topic]")?.getAttribute("data-topic")).toBe(
            "lunch",
        );
        // The arrow keys go back to it from the search.
        press(container.querySelector(".filter-field-input")!, "ArrowDown");
        expect(document.activeElement!.closest("[data-topic]")?.getAttribute("data-topic")).toBe(
            "lunch",
        );

        const search = container.querySelector<HTMLInputElement>(".filter-field-input")!;
        search.value = "lun";
        search.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(container.querySelector(".recent-view")!.scrollTop).toBe(0);
        click(container.querySelector(":scope .recent-cell-channel .recent-sort-button"));
        leave_and_come_back();
        expect(container.querySelector<HTMLInputElement>(".filter-field-input")!.value).toBe("lun");
        expect(names(container)).toEqual(["lunch"]);
        expect(
            container.querySelector(":scope .recent-cell-channel .recent-sort-button-active"),
        ).not.toBeNull();
    });

    it("goes back to where a search started once it is cleared", () => {
        const {container} = render_recent();
        const view = container.querySelector(".recent-view")!;
        const search = container.querySelector<HTMLInputElement>(".filter-field-input")!;
        function type(value: string): void {
            search.value = value;
            search.dispatchEvent(new Event("input", {bubbles: true}));
            flush();
        }
        press(search, "ArrowDown");
        press(document.activeElement!, "ArrowDown");
        view.scrollTop = 60;
        view.dispatchEvent(new Event("scroll"));
        search.focus();
        type("oth");
        expect(view.scrollTop).toBe(0);
        type("");
        expect(view.scrollTop).toBe(60);
        expect(document.activeElement).toBe(search);
        press(search, "ArrowDown");
        expect(document.activeElement!.textContent).toBe("lunch");
    });

    it("sets the compose box's reply target from the focused row", () => {
        const {container, state} = render_recent();
        const target = view_reply_target(state);
        chip(container, "Include DMs").focus();
        press(document.activeElement!, "ArrowDown");
        expect(target.current()).toEqual({kind: "dm", user_ids: [12]});
        // The conversation's last message, for Shift+R and @.
        expect(target.message_id()).toBe(4);
        press(document.activeElement!, "ArrowDown");
        expect(target.current()).toEqual({kind: "topic", channel_id: 9, topic: "lunch"});
        expect(target.message_id()).toBe(2);
        chip(container, "Unread").focus();
        expect(target.current()).toBeUndefined();
    });

    it("focuses the newest conversation once there is one, while more load", () => {
        const loaded = make_state();
        const {container, update} = render_recent(
            make_state({
                messages: {},
                recent_view_history: {
                    status: "loading",
                    oldest_message_id: undefined,
                    found_oldest: false,
                },
            }),
        );
        expect(document.activeElement).toBe(document.body);
        update((draft) => {
            draft.messages = loaded.messages;
        });
        const row = container.querySelector(".recent-row");
        expect(row?.contains(document.activeElement)).toBe(true);
    });

    it("leaves the focus where the user is when it loads", () => {
        const outside = document.createElement("button");
        document.body.append(outside);
        outside.focus();
        render_recent();
        expect(document.activeElement).toBe(outside);
        outside.remove();
    });

    it("tabs into the first row when nothing has focus, or else to the search box", () => {
        const {container} = render_recent();
        const tab = new KeyboardEvent("keydown", {key: "Tab", bubbles: true, cancelable: true});
        document.body.dispatchEvent(tab);
        flush();
        expect(tab.defaultPrevented).toBe(true);
        expect(document.activeElement!.textContent).toBe("Othello");

        // From a focused element, the browser moves the focus.
        const next_tab = new KeyboardEvent("keydown", {
            key: "Tab",
            bubbles: true,
            cancelable: true,
        });
        document.activeElement!.dispatchEvent(next_tab);
        expect(next_tab.defaultPrevented).toBe(false);

        const search = container.querySelector<HTMLInputElement>(".filter-field-input")!;
        search.value = "zzz";
        search.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        search.blur();
        press(document.body, "Tab", {shiftKey: true});
        expect(document.activeElement).toBe(search);
    });

    it("updates live", () => {
        const {container, update} = render_recent();
        update((draft) => {
            draft.messages[5] = make_channel_message({id: 5, stream_id: 9, topic: "dinner"});
            add_unread(draft, 5, {stream_id: 9, topic: "dinner"});
        });
        expect(names(container)).toEqual(["dinner", "Othello", "lunch"]);
        expect(
            container.querySelector(".recent-row")!.classList.contains("recent-row-unread"),
        ).toBe(true);
        vi.setSystemTime((now + 3600) * 1000);
        vi.advanceTimersByTime(60_000);
        flush();
        expect(container.querySelector(":scope .recent-row .recent-cell-time")!.textContent).toBe(
            "An hour ago",
        );
    });
});

it("keeps a topic that its open menu mutes for half a second", () => {
    vi.useFakeTimers({now: now * 1000});
    rendered = render_with_app(
        () => (
            <>
                <RecentView />
                <PopoverLayer />
            </>
        ),
        {state: make_state()},
    );
    const {container, update} = rendered;
    toggle_popover({
        kind: "topic",
        channel_id: 9,
        topic: "lunch",
        anchor: container.querySelector<HTMLElement>(".recent-conversation-name")!,
        placement: "bottom-start",
    });
    flush();
    expect(names(container)).toContain("lunch");
    update((draft) => {
        draft.user_topics = make_user_topics({9: {lunch: "muted"}});
    });
    vi.advanceTimersByTime(499);
    flush();
    expect(names(container)).toContain("lunch");
    vi.advanceTimersByTime(1);
    flush();
    expect(names(container)).not.toContain("lunch");

    // Muted in another way, such as by the row's button, it leaves at
    // once.
    update((draft) => {
        draft.user_topics[9] = {};
    });
    close_popover();
    flush();
    expect(names(container)).toContain("lunch");
    update((draft) => {
        draft.user_topics = make_user_topics({9: {lunch: "muted"}});
    });
    expect(names(container)).not.toContain("lunch");
});
