import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {Narrow} from "../../src/narrow_url.ts";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import {RightSidebar, buddy_list_chunk_size} from "../../src/right_sidebar/right_sidebar.tsx";
import type {AppActions, AppState, UserPresence} from "../../src/state/types.ts";
import {add_unread} from "../../src/state/unread.ts";
import {user_status_overlay} from "../../src/user_status/user_status_dialog.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {text_with_emoji} from "../fixtures/emoji_text.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {hover_tooltip} from "../fixtures/hover.ts";
import {mark_keyboard_used} from "../fixtures/keyboard.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

// The fixture's offline threshold is 140 seconds.
const active: UserPresence = {active_timestamp: 990, idle_timestamp: 990, server_timestamp: 1000};
const idle: UserPresence = {active_timestamp: 100, idle_timestamp: 990, server_timestamp: 1000};

let rendered: RenderedApp | undefined;

beforeEach(() => {
    // jsdom does not lay out, so it has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    close_popover();
    vi.useRealTimers();
    rendered?.dispose();
    rendered = undefined;
});

// Iago (11) is the current user.
function make_state(fields: Partial<AppState> = {}): AppState {
    return make_app_state({
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet", avatar_url: "/hamlet.png"}),
            11: make_user({user_id: 11, full_name: "Iago"}),
            12: make_user({user_id: 12, full_name: "Othello"}),
            13: make_user({user_id: 13, full_name: "Polonius", is_guest: true}),
            15: make_user({user_id: 15, full_name: "Former", is_active: false}),
        },
        presences: {8: idle, 12: active},
        channel_subscribers: {9: {status: "loaded", subscribed: {8: true, 11: true}}},
        ...fields,
    });
}

function render_sidebar(
    narrow: Narrow | undefined,
    options: {state?: AppState; actions?: Partial<AppActions>} = {},
): RenderedApp & {set_narrow: (narrow: Narrow | undefined) => void; filter: HTMLInputElement} {
    const [current_narrow, set_current_narrow] = createSignal(narrow);
    let filter: HTMLInputElement | undefined;
    rendered = render_with_app(
        () => (
            <RightSidebar
                narrow={current_narrow()}
                filter_input_ref={(element) => {
                    filter = element;
                }}
            />
        ),
        {state: options.state ?? make_state(), ...options},
    );
    return {
        ...rendered,
        set_narrow(next) {
            set_current_narrow(next);
            flush();
        },
        filter: filter!,
    };
}

// Hovers a row, and gives its tooltip's lines.
function tooltip_lines(row: Element): string[] {
    row.dispatchEvent(new PointerEvent("pointerenter", {pointerType: "mouse"}));
    flush();
    const tooltip = document.querySelector("[role='tooltip']");
    const lines = [...(tooltip?.querySelectorAll(":scope .user-tooltip > div") ?? [])].map(
        (line) => line.textContent,
    );
    row.dispatchEvent(new PointerEvent("pointerleave", {pointerType: "mouse"}));
    flush();
    return lines;
}

function rows(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".buddy-row")].map((row) => row.textContent);
}

function headers(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".buddy-list-section-toggle")].map(
        (header) => `${header.textContent} ${header.getAttribute("aria-expanded")}`,
    );
}

function type_filter(filter: HTMLInputElement, text: string): void {
    filter.value = text;
    filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

describe("RightSidebar", () => {
    it("opens the card from an avatar, and the status dialog from one's own emoji", () => {
        const state = make_state({
            user_status_emoji: {
                8: {emoji_name: "calendar", emoji_code: "1f4c5", reaction_type: "unicode_emoji"},
                11: {emoji_name: "calendar", emoji_code: "1f4c5", reaction_type: "unicode_emoji"},
            },
        });
        state.user_settings.user_list_style = "with_avatar";
        const app = render_sidebar(undefined, {state});
        function click(user_id: number, selector: string): MouseEvent {
            const event = new MouseEvent("click", {bubbles: true, cancelable: true});
            app.container
                .querySelector(
                    `:scope .buddy-row[data-user-id="${CSS.escape(String(user_id))}"] ${selector}`,
                )!
                .dispatchEvent(event);
            flush();
            return event;
        }
        expect(click(8, ".buddy-avatar").defaultPrevented).toBe(true);
        expect(open_popover()).toMatchObject({kind: "user_card", user_id: 8});
        click(8, ".buddy-avatar");
        expect(open_popover()).toBeUndefined();

        const overlay = user_status_overlay(app.state);
        expect(click(8, ".buddy-status-emoji-anchor").defaultPrevented).toBe(false);
        expect(overlay.is_open()).toBe(false);
        expect(click(11, ".buddy-status-emoji-anchor").defaultPrevented).toBe(true);
        expect(overlay.is_open()).toBe(true);
    });

    it("lists users with their presence, without headers in a view without sections", () => {
        const {container, filter} = render_sidebar({kind: "combined_feed"});
        expect(filter.placeholder).toBe("Filter users");
        expect(headers(container)).toEqual([]);
        expect(rows(container)).toEqual([
            "Iago (you)Active now",
            "OthelloActive now",
            "King HamletIdle",
            "Polonius (guest)Offline",
        ]);
        const row = (user_id: number): HTMLAnchorElement =>
            container.querySelector(`.buddy-row[data-user-id="${CSS.escape(String(user_id))}"]`)!;
        expect(row(8).getAttribute("href")).toBe("#narrow/dm/8-King-Hamlet");
        expect(row(8).hasAttribute("data-tooltip")).toBe(false);
        expect(tooltip_lines(row(8))).toEqual(["King Hamlet", "Idle"]);
        expect(tooltip_lines(row(11))).toEqual(["Iago (you)", "Active now"]);
        expect(tooltip_lines(row(13))).toEqual(["Polonius", "Not active in the last year"]);
        expect(row(8).querySelector(".presence-dot-idle")).not.toBeNull();
        expect(row(8).querySelector("img")?.getAttribute("src")).toBe("/hamlet.png");
        expect(row(12).querySelector("img")?.getAttribute("src")).toBe("/avatar/12");
        expect(row(13).classList.contains("buddy-row-offline")).toBe(true);
        expect(row(12).classList.contains("buddy-row-offline")).toBe(false);
    });

    it("shows status, guests and unread direct messages live", () => {
        const {container, update} = render_sidebar(undefined);
        update((draft) => {
            draft.user_status_texts[12] = "In a meeting";
            draft.user_status_emoji[12] = {
                emoji_name: "calendar",
                emoji_code: "1f4c5",
                reaction_type: "unicode_emoji",
            };
            draft.user_status_emoji[8] = {
                emoji_name: "zulip",
                emoji_code: "zulip",
                reaction_type: "zulip_extra_emoji",
            };
            add_unread(draft, 1, {conversation: "12"});
            add_unread(draft, 2, {conversation: "12"});
            add_unread(draft, 3, {conversation: "8,12"});
            draft.realm.realm_enable_guest_user_indicator = false;
        });
        const othello = container.querySelector('.buddy-row[data-user-id="12"]')!;
        expect(text_with_emoji(othello)).toBe("Othello📅Active nowIn a meeting2");
        expect(tooltip_lines(othello)).toEqual(["Othello", "Active now"]);
        expect(othello.querySelector(".buddy-unread-count")?.textContent).toBe("2");
        // Zulip's and the organization's emoji show as images.
        const hamlet = container.querySelector('.buddy-row[data-user-id="8"]')!;
        expect(hamlet.textContent).toBe("King HamletIdle");
        expect(hamlet.querySelector("img.buddy-status-emoji")?.getAttribute("src")).toBe(
            "/static/generated/emoji/images/emoji/unicode/zulip.png",
        );
        update((draft) => {
            draft.realm_emoji["7"] = {
                id: "7",
                name: "party_parrot",
                source_url: "/user_avatars/2/emoji/parrot.gif",
                still_url: null,
                deactivated: false,
                author_id: null,
            };
            draft.user_status_emoji[8] = {
                emoji_name: "party_parrot",
                emoji_code: "7",
                reaction_type: "realm_emoji",
            };
        });
        expect(hamlet.querySelector("img.buddy-status-emoji")?.getAttribute("src")).toBe(
            "/user_avatars/2/emoji/parrot.gif",
        );
        // An animated emoji plays only while the mouse is on the row.
        update((draft) => {
            draft.realm_emoji["7"]!.still_url = "/user_avatars/2/emoji/parrot-still.png";
        });
        const src = (): string | null | undefined =>
            hamlet.querySelector("img.buddy-status-emoji")?.getAttribute("src");
        expect(src()).toBe("/user_avatars/2/emoji/parrot-still.png");
        hamlet.dispatchEvent(new MouseEvent("mouseenter"));
        flush();
        expect(src()).toBe("/user_avatars/2/emoji/parrot.gif");
        hamlet.dispatchEvent(new MouseEvent("mouseleave"));
        flush();
        expect(src()).toBe("/user_avatars/2/emoji/parrot-still.png");
        expect(rows(container)).toContain("PoloniusOffline");
        expect(tooltip_lines(container.querySelector('.buddy-row[data-user-id="13"]')!)).toEqual([
            "Polonius",
            "Not active in the last year",
        ]);
    });

    it("follows the user list style live, with avatars by default", () => {
        const {container, update} = render_sidebar(undefined);
        update((draft) => {
            draft.user_status_texts[12] = "In a meeting";
        });
        const othello = (): HTMLElement =>
            container.querySelector('.buddy-row[data-user-id="12"]')!;
        expect(othello().querySelector(".buddy-avatar")).not.toBeNull();
        expect(othello().querySelector(".buddy-status-text")?.textContent).toBe("In a meeting");

        update((draft) => {
            draft.user_settings.user_list_style = "with_status";
        });
        expect(othello().querySelector(".buddy-avatar")).toBeNull();
        expect(othello().querySelector(".presence-dot")?.className).toBe(
            "presence-dot presence-dot-active",
        );
        expect(othello().querySelector(".buddy-status-text")?.textContent).toBe("In a meeting");
        expect(othello().classList.contains("buddy-row-with-status-text")).toBe(true);
        // The row shows all of the status text, so the tooltip leaves
        // it out.
        expect(tooltip_lines(othello())).toEqual(["Othello", "Active now"]);
        const hamlet = container.querySelector('.buddy-row[data-user-id="8"]')!;
        expect(hamlet.querySelector(".buddy-status-text")).toBeNull();
        expect(hamlet.classList.contains("buddy-row-with-status-text")).toBe(false);
        update((draft) => {
            Reflect.deleteProperty(draft.user_status_texts, 12);
        });
        expect(othello().querySelector(".buddy-status-text")).toBeNull();

        update((draft) => {
            draft.user_status_texts[12] = "In a meeting";
            draft.user_settings.user_list_style = "compact";
        });
        expect(othello().querySelector(".buddy-avatar")).toBeNull();
        expect(othello().querySelector(".presence-dot")).not.toBeNull();
        expect(othello().querySelector(".buddy-status-text")).toBeNull();
        expect(tooltip_lines(othello())).toEqual(["Othello", "In a meeting", "Active now"]);
    });

    it("splits a channel's subscribers from the others, which start collapsed", () => {
        const {container} = render_sidebar({kind: "channel", channel_id: 9});
        expect(headers(container)).toEqual(["This channel (2) true", "Others (2) false"]);
        expect(rows(container)).toEqual(["Iago (you)Active now", "King HamletIdle"]);

        const others = container.querySelectorAll<HTMLButtonElement>(
            ".buddy-list-section-toggle",
        )[1]!;
        const list_id = others.getAttribute("aria-controls")!;
        expect(document.querySelector(`[id="${CSS.escape(list_id)}"]`)).toBeNull();
        others.click();
        flush();
        expect(document.querySelector(`[id="${CSS.escape(list_id)}"]`)?.textContent).toBe(
            "OthelloActive nowPolonius (guest)Offline",
        );
        container.querySelector<HTMLButtonElement>(".buddy-list-section-toggle")!.click();
        flush();
        expect(headers(container)).toEqual(["This channel (2) false", "Others (2) true"]);
        expect(rows(container)).toEqual(["OthelloActive now", "Polonius (guest)Offline"]);
    });

    it("says in a tooltip how many users of which kind a section has", () => {
        const {container, set_narrow} = render_sidebar({kind: "channel", channel_id: 9});
        const toggles = container.querySelectorAll<HTMLButtonElement>(".buddy-list-section-toggle");
        mark_keyboard_used();
        const tooltip_of = (toggle: HTMLButtonElement): string | undefined => {
            toggle.focus();
            flush();
            const id = toggle.getAttribute("aria-describedby") ?? "";
            const text = document.querySelector(`[id="${CSS.escape(id)}"]`)?.textContent;
            toggle.blur();
            flush();
            return text;
        };
        expect(tooltip_of(toggles[0]!)).toBe("2 other subscribers");
        expect(tooltip_of(toggles[1]!)).toBe("2 other users");
        set_narrow({kind: "dm", user_ids: [8]});
        expect(
            tooltip_of(container.querySelector<HTMLButtonElement>(".buddy-list-section-toggle")!),
        ).toBe("2 participants");

        const state = make_state({channel_subscribers: {9: {status: "failed", subscribed: {}}}});
        state.channels[9]!.subscriber_count = 40;
        const failed = render_sidebar({kind: "channel", channel_id: 9}, {state}).container;
        expect(tooltip_of(failed.querySelector(".buddy-list-section-toggle")!)).toBe(
            "40 total subscribers",
        );
    });

    it("says in the chevron's tooltip that it folds the section", () => {
        vi.useFakeTimers();
        try {
            const {container} = render_sidebar({kind: "channel", channel_id: 9});
            const [open, collapsed] = container.querySelectorAll(
                ".buddy-list-section-chevron-anchor",
            );
            expect(hover_tooltip(open!, 1500)).toBe("Collapse section");
            open!.closest("button")!.dispatchEvent(new PointerEvent("pointerleave"));
            vi.advanceTimersByTime(1000);
            flush();
            expect(hover_tooltip(collapsed!, 1500)).toBe("Expand section");
        } finally {
            vi.useRealTimers();
        }
    });

    it("links to all users where it leaves out those long away", () => {
        const user_ids = Array.from({length: 700}, (_, index) => index + 100);
        const state = make_state({
            users: Object.fromEntries(
                [11, ...user_ids].map((user_id) => [
                    user_id,
                    make_user({user_id, full_name: `User ${user_id}`}),
                ]),
            ),
            channel_subscribers: {
                9: {
                    status: "loaded",
                    subscribed: Object.fromEntries(
                        [11, ...user_ids.slice(0, 100)].map((user_id) => [user_id, true]),
                    ),
                },
            },
        });
        const {container, filter, set_narrow} = render_sidebar(
            {kind: "channel", channel_id: 9},
            {state},
        );
        const links = (): string[] =>
            [...container.querySelectorAll(".buddy-list-view-all-link")].map(
                (link) => `${link.textContent} ${link.getAttribute("href")}`,
            );
        // The others' link goes with their collapsed section.
        expect(links()).toEqual(["View all subscribers #channels/9/Denmark/subscribers"]);
        container.querySelectorAll<HTMLButtonElement>(".buddy-list-section-toggle")[1]!.click();
        flush();
        expect(links()).toEqual([
            "View all subscribers #channels/9/Denmark/subscribers",
            "View all users #organization/users",
        ]);
        type_filter(filter, "User 1");
        expect(links()).toEqual([]);
        type_filter(filter, "");
        set_narrow({kind: "combined_feed"});
        expect(links()).toEqual(["View all users #organization/users"]);
        set_narrow({kind: "dm", user_ids: [100]});
        expect(links()).toEqual(["View all users #organization/users"]);
    });

    it("says when a channel has no subscribers to show", () => {
        const state = make_state({
            channel_subscribers: {9: {status: "loaded", subscribed: {}}},
            messages: {1: make_channel_message({id: 1, sender_id: 12})},
            narrows: {
                "topic:9:lunch": {
                    message_ids: [1],
                    found_oldest: true,
                    found_newest: true,
                    loading: false,
                    failed: false,
                },
            },
        });
        const {container, set_narrow} = render_sidebar({kind: "channel", channel_id: 9}, {state});
        expect(container.querySelector(".buddy-list-empty")?.textContent).toBe("No subscribers.");

        set_narrow({kind: "topic", channel_id: 9, topic: "lunch"});
        expect(headers(container)).toEqual([
            "This conversation (1) true",
            "This channel (0) true",
            "Others (3) false",
        ]);
        expect(container.querySelector(".buddy-list-empty")?.textContent).toBe(
            "No other subscribers.",
        );
        // The participant is not subscribed, as the tooltip says.
        const othello = container.querySelector('.buddy-row[data-user-id="12"]')!;
        expect(tooltip_lines(othello)).toEqual([
            "Othello",
            "Not subscribed to this channel.",
            "Active now",
        ]);
        expect(othello.querySelector(".buddy-name-unsubscribed")?.textContent).toBe("Othello");
        container.querySelector<HTMLButtonElement>(".buddy-list-section-toggle")!.click();
        flush();
        expect(headers(container)[0]).toBe("This conversation (1) false");
    });

    it("shows a direct message conversation and its deactivated participants", () => {
        const {container} = render_sidebar({kind: "dm", user_ids: [15]});
        expect(headers(container)).toEqual(["This conversation (2) true", "Others (3) false"]);
        const former = container.querySelector('.buddy-row[data-user-id="15"]')!;
        expect(former.textContent).toBe("FormerDeactivated");
        expect(tooltip_lines(former)).toEqual(["Former", "This user has been deactivated."]);
        expect(former.classList.contains("buddy-row-offline")).toBe(true);
        expect(former.querySelector(".presence-dot-deactivated")).not.toBeNull();
        expect(former.querySelector(".zulip-icon-deactivated-circle")).not.toBeNull();
    });

    it("filters users, opening every section, and clears on Escape", () => {
        const {container, filter, set_narrow} = render_sidebar({kind: "channel", channel_id: 9});
        type_filter(filter, "o, p");
        expect(headers(container)).toEqual(["This channel (2) true", "Others (2) true"]);
        expect(rows(container)).toEqual(["OthelloActive now", "Polonius (guest)Offline"]);
        expect(container.querySelector(".buddy-list-empty")?.textContent).toBe(
            "No matching users.",
        );

        type_filter(filter, "nobody");
        expect(
            [...container.querySelectorAll(".buddy-list-empty")].map((empty) => empty.textContent),
        ).toEqual(["No matching users.", "No matching users."]);

        set_narrow(undefined);
        expect(container.querySelector(".buddy-list-empty")?.textContent).toBe(
            "No matching users.",
        );

        // Escape clears the filter, and goes no further.
        let escaped = false;
        const on_keydown = (): void => {
            escaped = true;
        };
        document.addEventListener("keydown", on_keydown);
        filter.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
        flush();
        expect(filter.value).toBe("");
        expect(rows(container)).toHaveLength(4);
        expect(escaped).toBe(false);
        // With no filter, it reaches the layout, which closes the
        // overlay.
        filter.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
        filter.dispatchEvent(new KeyboardEvent("keydown", {key: "a", bubbles: true}));
        expect(escaped).toBe(true);
        document.removeEventListener("keydown", on_keydown);
    });

    it("moves a cursor through the list with the arrow keys, and opens on Enter", () => {
        const {container, filter} = render_sidebar({kind: "channel", channel_id: 9});
        const press = (key: string, target: Element = filter): KeyboardEvent => {
            const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true});
            target.dispatchEvent(event);
            flush();
            return event;
        };
        const highlighted = (): string | undefined =>
            container.querySelector(".buddy-row-highlighted")?.getAttribute("data-user-id") ??
            undefined;
        filter.focus();
        flush();
        // The cursor shows on the first arrow key, where it is.
        expect(highlighted()).toBeUndefined();
        expect(press("ArrowDown").defaultPrevented).toBe(true);
        expect(highlighted()).toBe("11");
        press("ArrowDown");
        expect(highlighted()).toBe("8");
        // The others are collapsed, so the cursor stays.
        press("ArrowDown");
        expect(highlighted()).toBe("8");
        press("ArrowUp");
        expect(highlighted()).toBe("11");
        press("ArrowUp");
        expect(highlighted()).toBe("11");

        // Typing shows the cursor on the first match.
        type_filter(filter, "oth");
        expect(highlighted()).toBe("12");
        press("Enter");
        expect(window.location.hash).toBe("#narrow/dm/12-Othello");
        expect(filter.value).toBe("");
        expect(highlighted()).toBeUndefined();
        window.location.hash = "";
    });

    it("ends the search when another message view opens", () => {
        const {filter, set_narrow} = render_sidebar({kind: "channel", channel_id: 9});
        const text = (): string => filter.value;
        type_filter(filter, "oth");
        // The route may give the same view again, as a new object.
        set_narrow({kind: "channel", channel_id: 9});
        flush();
        expect(text()).toBe("oth");
        // Inbox, Recent and the like leave it.
        set_narrow(undefined);
        flush();
        expect(text()).toBe("oth");
        set_narrow({kind: "combined_feed"});
        flush();
        expect(text()).toBe("");
    });

    it("moves the focus between rows with the arrow keys", () => {
        const {container} = render_sidebar({kind: "channel", channel_id: 9});
        const press = (key: string): void => {
            document.activeElement!.dispatchEvent(
                new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}),
            );
            flush();
        };
        const focused_user = (): string | null | undefined =>
            document.activeElement?.closest(".buddy-row")?.getAttribute("data-user-id");
        container.querySelector<HTMLElement>(".buddy-list-section-toggle")!.focus();
        press("ArrowDown");
        expect(focused_user()).toBe("11");
        press("ArrowDown");
        expect(focused_user()).toBe("8");
        press("ArrowDown");
        expect(focused_user()).toBe("8");
        press("ArrowUp");
        expect(focused_user()).toBe("11");
    });

    it("links to the invitation dialog for users who may invite, live", () => {
        // Iago (11) is a member; the fixture lets members invite by
        // email and administrators create links.
        const state = make_state({
            user_groups: {
                11: make_user_group({id: 11, name: "role:administrators", members: []}),
                14: make_user_group({id: 14, name: "role:members", members: [11]}),
            },
        });
        const {container, update} = render_sidebar(undefined, {state});
        const link = (): HTMLAnchorElement | null =>
            container.querySelector(".buddy-list-invite-link");
        expect(link()?.textContent).toBe("Invite to organization");
        expect(link()?.getAttribute("href")).toBe("#invite");

        update((draft) => {
            draft.realm.realm_can_invite_users_group = 11;
        });
        expect(link()).toBeNull();
        update((draft) => {
            draft.realm.realm_create_multiuse_invite_group = {
                direct_members: [11],
                direct_subgroups: [],
            };
        });
        expect(link()).not.toBeNull();
        // Guests never may, whatever the settings say.
        update((draft) => {
            draft.users[11]!.is_guest = true;
        });
        expect(link()).toBeNull();
    });

    it("loads a channel's subscribers before splitting the list", () => {
        const loading = Promise.withResolvers<undefined>();
        const loaded: number[] = [];
        const {container, update, set_narrow} = render_sidebar(
            {kind: "channel", channel_id: 10},
            {
                actions: {
                    async load_channel_subscribers(channel_id) {
                        loaded.push(channel_id);
                        await loading.promise;
                    },
                },
            },
        );
        expect(loaded).toEqual([10]);
        expect(container.querySelector(".buddy-list-loading")?.textContent).toBe("Loading…");
        expect(rows(container)).toEqual([]);

        update((draft) => {
            draft.channel_subscribers[10] = {status: "loaded", subscribed: {12: true}};
        });
        loading.resolve(undefined);
        expect(headers(container)[0]).toBe("This channel (1) true");

        // A failed load shows everyone as others.
        update((draft) => {
            draft.channel_subscribers[10] = {status: "failed", subscribed: {}};
        });
        expect(headers(container)).toEqual(["This channel (0) true", "Others (4) false"]);

        set_narrow({kind: "topic", channel_id: 9, topic: "lunch"});
        expect(loaded).toEqual([10]);
    });

    it("ignores a failure to load a channel's subscribers", async () => {
        const {container} = render_sidebar(
            {kind: "channel", channel_id: 10},
            {
                actions: {
                    async load_channel_subscribers() {
                        await Promise.resolve();
                        throw new Error("offline");
                    },
                },
            },
        );
        await Promise.resolve();
        await Promise.resolve();
        expect(container.querySelector(".buddy-list-loading")).not.toBeNull();
    });

    it("draws a long list in chunks as it scrolls", () => {
        const state = make_state();
        for (let index = 0; index < 240; index += 1) {
            const user_id = 1000 + index;
            state.users[user_id] = make_user({user_id, full_name: `User ${String(user_id)}`});
        }
        const {container, filter} = render_sidebar(undefined, {state});
        const list = container.querySelector<HTMLElement>(".buddy-list")!;
        expect(rows(container)).toHaveLength(buddy_list_chunk_size);

        // Far from the end, nothing more is drawn.
        Object.defineProperties(list, {
            scrollHeight: {value: 3400, configurable: true},
            clientHeight: {value: 600, configurable: true},
        });
        list.scrollTop = 0;
        list.dispatchEvent(new Event("scroll"));
        flush();
        expect(rows(container)).toHaveLength(buddy_list_chunk_size);

        list.scrollTop = 2400;
        list.dispatchEvent(new Event("scroll"));
        flush();
        expect(rows(container)).toHaveLength(2 * buddy_list_chunk_size);

        // A new filter starts again with the first chunk.
        type_filter(filter, "user");
        expect(rows(container)).toHaveLength(buddy_list_chunk_size);
    });

    it("counts thousands of users compactly", () => {
        const state = make_state({channel_subscribers: {9: {status: "loaded", subscribed: {}}}});
        for (let index = 0; index < 1500; index += 1) {
            const user_id = 1000 + index;
            state.users[user_id] = make_user({user_id});
            state.channel_subscribers[9]!.subscribed[user_id] = true;
        }
        const {container} = render_sidebar({kind: "channel", channel_id: 9}, {state});
        expect(headers(container)[0]).toBe("This channel (1.5K) true");
    });

    it("counts the last seen time from when the tooltip shows", () => {
        vi.useFakeTimers({toFake: ["Date"]});
        vi.setSystemTime(new Date((100 + 5 * 60) * 1000));
        const state = make_state();
        state.presences[13] = {active_timestamp: 100, idle_timestamp: 100, server_timestamp: 1000};
        const {container} = render_sidebar(undefined, {state});
        const polonius = container.querySelector<HTMLElement>('.buddy-row[data-user-id="13"]')!;
        expect(tooltip_lines(polonius)[1]).toBe("Active 5 minutes ago");

        vi.setSystemTime(new Date((100 + 15 * 60) * 1000));
        expect(tooltip_lines(polonius)[1]).toBe("Active 15 minutes ago");

        // Keyboard focus shows it too, describing the row.
        vi.setSystemTime(new Date((100 + 25 * 60) * 1000));
        vi.spyOn(polonius, "matches").mockReturnValue(true);
        mark_keyboard_used();
        polonius.focus();
        flush();
        const tooltip = document.querySelector("[role='tooltip']")!;
        expect(polonius.getAttribute("aria-describedby")).toBe(tooltip.id);
        expect(tooltip.textContent).toBe("PoloniusActive 25 minutes ago");
        polonius.blur();
        flush();
        expect(document.querySelector("[role='tooltip']")).toBeNull();
    });

    it("updates a shown tooltip live, and names a hovered status emoji", () => {
        vi.useFakeTimers();
        const {container, update} = render_sidebar(undefined);
        update((draft) => {
            draft.user_status_emoji[12] = {
                emoji_name: "calendar",
                emoji_code: "1f4c5",
                reaction_type: "unicode_emoji",
            };
        });
        const othello = container.querySelector<HTMLElement>('.buddy-row[data-user-id="12"]')!;
        othello.dispatchEvent(new PointerEvent("pointerenter", {pointerType: "mouse"}));
        flush();
        const tooltip_text = (): string[] =>
            [...document.querySelectorAll("[role='tooltip']")].map((tooltip) =>
                text_with_emoji(tooltip),
            );
        expect(tooltip_text()).toEqual(["OthelloActive now"]);
        update((draft) => {
            draft.users[12]!.full_name = "Othello, the Moor";
        });
        expect(tooltip_text()).toEqual(["Othello, the MoorActive now"]);

        // As in the web app, the emoji's tooltip replaces the row's.
        const emoji = othello.querySelector(".buddy-status-emoji-anchor")!;
        emoji.dispatchEvent(new PointerEvent("pointerenter", {pointerType: "mouse"}));
        flush();
        expect(tooltip_text()).toEqual([]);
        vi.advanceTimersByTime(750);
        flush();
        expect(tooltip_text()).toEqual(["📅:calendar:"]);
        emoji.dispatchEvent(new PointerEvent("pointerleave", {pointerType: "mouse"}));
        flush();
        expect(tooltip_text()).toEqual(["Othello, the MoorActive now"]);
        othello.dispatchEvent(new PointerEvent("pointerleave", {pointerType: "mouse"}));
        flush();
        expect(tooltip_text()).toEqual([]);
    });

    it("keeps the list's order while a user card from it is open", () => {
        const {container, update, filter} = render_sidebar(undefined);
        expect(rows(container)).toEqual([
            "Iago (you)Active now",
            "OthelloActive now",
            "King HamletIdle",
            "Polonius (guest)Offline",
        ]);
        const card_button = container.querySelector<HTMLButtonElement>(
            ':scope .buddy-list-item:has(.buddy-row[data-user-id="8"]) .sidebar-popover-trigger',
        )!;
        card_button.click();
        flush();
        expect(open_popover()?.kind).toBe("user_card");

        // King Hamlet becomes active, but stays where he is, as in
        // the web app.
        update((draft) => {
            draft.presences[8] = active;
        });
        expect(rows(container)).toEqual([
            "Iago (you)Active now",
            "OthelloActive now",
            "King HamletActive now",
            "Polonius (guest)Offline",
        ]);

        // The list sorts again once the card closes.
        close_popover();
        flush();
        expect(rows(container)).toEqual([
            "Iago (you)Active now",
            "King HamletActive now",
            "OthelloActive now",
            "Polonius (guest)Offline",
        ]);

        // A search still redraws the list with the card open.
        card_button.click();
        flush();
        type_filter(filter, "pol");
        expect(rows(container)).toEqual(["Polonius (guest)Offline"]);
    });
});
