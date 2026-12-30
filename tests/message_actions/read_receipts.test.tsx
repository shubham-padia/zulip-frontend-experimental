import {createStore, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {
    count_possible_readers,
    read_receipt_users,
} from "../../src/message_actions/read_receipts.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {
    clean_up_feed_environment,
    control,
    menu,
    press,
    render_feed,
    row,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";
import {is_popover_open} from "../fixtures/popover.ts";

beforeEach(setup_feed_environment);
afterEach(() => {
    vi.useRealTimers();
    clean_up_feed_environment();
});

type FeedApp = Awaited<ReturnType<typeof render_feed>>;

function item(): HTMLElement | null {
    return document.querySelector<HTMLElement>(".message-menu-read_receipts");
}

function label(): string | undefined {
    return item()?.querySelector(".popover-menu-item-label")?.textContent;
}

function list(): HTMLElement | null {
    return document.querySelector<HTMLElement>(".readers-popover");
}

function readers(): HTMLButtonElement[] {
    return [...document.querySelectorAll<HTMLButtonElement>(".reader")];
}

function names(): string[] {
    return readers().map((reader) => reader.textContent);
}

async function open_menu(app: FeedApp, id: number): Promise<void> {
    control(app, id, "menu").click();
    await settle();
}

async function open_list(app: FeedApp, id: number): Promise<void> {
    await open_menu(app, id);
    item()!.click();
    await settle();
}

// The channel of the messages, with these subscribers.
function subscribe(app: FeedApp, user_ids: number[]): void {
    app.update((draft) => {
        draft.channel_subscribers[9] = {
            status: "loaded",
            subscribed: Object.fromEntries(user_ids.map((user_id) => [user_id, true])),
        };
    });
}

function read_by(user_ids: number[]): {get_read_receipts: () => Promise<number[]>} {
    return {
        async get_read_receipts() {
            await Promise.resolve();
            return user_ids;
        },
    };
}

describe("read_receipt_users", () => {
    it("sorts by name, and names users the client does not know", () => {
        const state = make_app_state({
            users: {
                3: make_user({user_id: 3, full_name: "zoe"}),
                4: make_user({user_id: 4, full_name: "Ángel", avatar_url: null}),
            },
        });
        expect(read_receipt_users([3, 4, 99], state)).toEqual([
            {user_id: 4, full_name: "Ángel"},
            {user_id: 99, full_name: "Unknown user"},
            {user_id: 3, full_name: "zoe"},
        ]);
    });
});

describe("count_possible_readers", () => {
    it("counts whoever could be listed, and whoever is", () => {
        const [state] = createStore(
            make_app_state({
                users: {
                    1: make_user({user_id: 1}),
                    2: make_user({user_id: 2}),
                    3: make_user({user_id: 3, is_bot: true}),
                    4: make_user({user_id: 4, is_active: false}),
                    5: make_user({user_id: 5}),
                    6: make_user({user_id: 6}),
                },
                muted_users: {5: 1700000000},
                channel_subscribers: {
                    9: {
                        status: "loaded",
                        // User 99 is one the current user can't access.
                        subscribed: {1: true, 2: true, 3: true, 4: true, 5: true, 99: true},
                    },
                    10: {status: "failed", subscribed: {}},
                },
            }),
        );
        const message = make_channel_message({id: 1, sender_id: 1});
        expect(count_possible_readers(message, [], state)).toBe(2);
        // User 6 has left the channel, and user 3 is a bot that reads.
        expect(count_possible_readers(message, [2, 3, 6], state)).toBe(4);
        expect(count_possible_readers({...message, stream_id: 10}, [2], state)).toBeUndefined();
        expect(count_possible_readers({...message, stream_id: 11}, [2], state)).toBeUndefined();
        expect(
            count_possible_readers(
                make_direct_message({id: 2, sender_id: 1, recipient_ids: [1, 2, 6]}),
                [2],
                state,
            ),
        ).toBe(2);
    });
});

describe("who has read a message", () => {
    it("says how many in the menu, once both numbers are known", async () => {
        const receipts = Promise.withResolvers<number[]>();
        const app = await render_feed({get_read_receipts: async () => receipts.promise});
        await open_list(app, 1);
        expect(label()).toBe("View read receipts");
        expect(list()!.querySelector(".loading-indicator")).not.toBeNull();
        expect(app.actions.calls).toContainEqual(["load_channel_subscribers", 9]);
        receipts.resolve([12, 11]);
        await settle();
        expect(label()).toBe("View read receipts");
        expect(item()!.querySelector(".readers-pictures")).toBeNull();
        subscribe(app, [8, 11, 12]);
        // Not the sender, user 8.
        expect(label()).toBe("Read by 2 of 2");
        expect(item()!.querySelectorAll(".readers-picture")).toHaveLength(2);
        expect(list()!.querySelector(".loading-indicator")).toBeNull();
        app.update((draft) => {
            draft.channel_subscribers[9]!.status = "failed";
        });
        expect(label()).toBe("Read by 2");
        app.dispose();
    });

    it("counts the people of a direct message", async () => {
        const app = await render_feed(read_by([11]));
        app.update((draft) => {
            draft.messages[1] = make_direct_message({
                id: 1,
                sender_id: 8,
                recipient_ids: [8, 11, 12],
            });
        });
        await open_menu(app, 1);
        expect(label()).toBe("Read by 1 of 2");
        app.dispose();
    });

    it("lists their names beside the item, live", async () => {
        const app = await render_feed(read_by([12, 11]));
        subscribe(app, [8, 11, 12]);
        await open_menu(app, 1);
        expect(item()!.getAttribute("aria-expanded")).toBe("false");
        item()!.click();
        await settle();
        expect(menu()).not.toBeNull();
        expect(item()!.getAttribute("aria-expanded")).toBe("true");
        expect(is_popover_open(list()!)).toBe(true);
        expect(list()!.getAttribute("aria-label")).toBe("Read by 2 of 2");
        expect(names()).toEqual(["Iago", "Othello, the Moor of Venice"]);
        expect(document.querySelector(".readers-filter")).toBeNull();
        app.update((draft) => {
            draft.users[11]!.full_name = "Zoe";
        });
        expect(names()).toEqual(["Othello, the Moor of Venice", "Zoe"]);
        item()!.click();
        await settle();
        expect(list()).toBeNull();
        expect(menu()).not.toBeNull();
        app.dispose();
    });

    it("says that no one has read it, with nothing to open", async () => {
        const app = await render_feed(read_by([]));
        await open_menu(app, 1);
        expect(label()).toBe("No one has read this message yet.");
        expect(item()!.getAttribute("aria-disabled")).toBe("true");
        item()!.click();
        await settle();
        expect(menu()).not.toBeNull();
        expect(list()).toBeNull();
        app.dispose();
    });

    it("says so where the names would be, for Shift+V", async () => {
        const app = await render_feed(read_by([]));
        press("V", {shiftKey: true});
        await settle();
        expect(list()!.textContent).toBe("No one has read this message yet.");
        expect(list()!.contains(document.activeElement)).toBe(true);
        press("ArrowLeft", {}, document.activeElement!);
        await settle();
        expect(list()).toBeNull();
        expect(label()).toBe("No one has read this message yet.");
        expect(menu()!.contains(document.activeElement)).toBe(true);
        app.dispose();
    });

    it("refreshes every minute while the menu is open", async () => {
        vi.useFakeTimers({toFake: ["setInterval", "clearInterval"]});
        let user_ids = [8];
        const calls: number[] = [];
        const app = await render_feed({
            async get_read_receipts(message_id) {
                calls.push(message_id);
                await Promise.resolve();
                return user_ids;
            },
        });
        await open_list(app, 2);
        expect(names()).toEqual(["King Hamlet"]);
        user_ids = [8, 12];
        vi.advanceTimersByTime(60_000);
        await settle();
        expect(names()).toEqual(["King Hamlet", "Othello, the Moor of Venice"]);
        expect(calls).toEqual([2, 2]);
        control(app, 2, "menu").click();
        await settle();
        expect(menu()).toBeNull();
        vi.advanceTimersByTime(60_000);
        await settle();
        expect(calls).toEqual([2, 2]);
        app.dispose();
    });

    it("keeps the focus in the list when the focused reader leaves it", async () => {
        vi.useFakeTimers({toFake: ["setInterval", "clearInterval"]});
        let user_ids = [8, 12];
        const app = await render_feed({
            async get_read_receipts() {
                await Promise.resolve();
                return user_ids;
            },
        });
        await open_list(app, 1);
        expect(document.activeElement).toBe(readers()[0]);
        user_ids = [12];
        vi.advanceTimersByTime(60_000);
        await settle();
        expect(names()).toEqual(["Othello, the Moor of Venice"]);
        expect(document.activeElement).toBe(readers()[0]);
        user_ids = [];
        vi.advanceTimersByTime(60_000);
        await settle();
        expect(list()!.textContent).toBe("No one has read this message yet.");
        expect(document.activeElement).toBe(list());
        app.dispose();
    });

    it("shows a failure, and keeps the list it has", async () => {
        vi.useFakeTimers({toFake: ["setInterval", "clearInterval"]});
        let error: ApiError | undefined = new ApiError({
            msg: "Invalid message(s)",
            code: "BAD_REQUEST",
            http_status: 400,
        });
        const app = await render_feed({
            async get_read_receipts() {
                await Promise.resolve();
                if (error !== undefined) {
                    throw error;
                }
                return [8];
            },
        });
        const error_text = (): string | undefined =>
            document.querySelector(".readers-error")?.textContent;
        await open_menu(app, 1);
        expect(label()).toBe("View read receipts");
        item()!.click();
        await settle();
        expect(error_text()).toBe("Failed to load read receipts.Invalid message(s)");
        expect(list()!.querySelector(".loading-indicator")).toBeNull();
        error = undefined;
        vi.advanceTimersByTime(60_000);
        await settle();
        expect(error_text()).toBeUndefined();
        expect(names()).toEqual(["King Hamlet"]);
        // The technical text of a server that fails is left out.
        error = new ApiError({
            msg: "Internal Server Error",
            code: "BAD_RESPONSE",
            http_status: 500,
        });
        vi.advanceTimersByTime(60_000);
        await settle();
        expect(error_text()).toBe("Failed to load read receipts.");
        expect(names()).toEqual(["King Hamlet"]);
        app.dispose();
    });

    it("filters a long list", async () => {
        const app = await render_feed(read_by(Array.from({length: 10}, (_, k) => 100 + k)));
        app.update((draft) => {
            for (let k = 0; k < 10; k += 1) {
                draft.users[100 + k] = make_user({user_id: 100 + k, full_name: `Person ${k}`});
            }
        });
        await open_list(app, 1);
        expect(names()).toHaveLength(10);
        const field = list()!.querySelector<HTMLInputElement>(".filter-field-input")!;
        expect(document.activeElement).toBe(field);
        field.value = "person 7";
        field.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        expect(names()).toEqual(["Person 7"]);
        press("ArrowDown", {}, field);
        expect(document.activeElement).toBe(readers()[0]);
        field.value = "nobody";
        field.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        expect(names()).toEqual([]);
        expect(list()!.querySelector(".readers-note")!.textContent).toBe("No matching users.");
        app.dispose();
    });

    it("does not open the keyboard of a touch screen for a long list", async () => {
        const app = await render_feed(read_by(Array.from({length: 10}, (_, k) => 100 + k)));
        vi.stubGlobal("matchMedia", (query: string) => ({
            matches: query.includes("hover: none"),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        }));
        await open_list(app, 1);
        expect(list()!.querySelector(".filter-field-input")).not.toBeNull();
        expect(document.activeElement).toBe(readers()[0]);
        app.dispose();
    });

    it("draws the first names of a very long list, and the last for the End key", async () => {
        const app = await render_feed(read_by(Array.from({length: 40}, (_, k) => 100 + k)));
        app.update((draft) => {
            for (let k = 0; k < 40; k += 1) {
                draft.users[100 + k] = make_user({
                    user_id: 100 + k,
                    full_name: `Person ${100 + k}`,
                });
            }
        });
        await open_list(app, 1);
        expect(names()).toHaveLength(31);
        expect(names().slice(-2)).toEqual(["Person 129", "Person 139"]);
        app.dispose();
    });

    it("follows the organization's setting, live", async () => {
        const app = await render_feed();
        await open_menu(app, 1);
        expect(item()).not.toBeNull();
        app.update((draft) => {
            draft.realm.realm_enable_read_receipts = false;
        });
        expect(item()).toBeNull();
        app.dispose();
    });

    it("has no receipts for Notification Bot's messages", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.messages[1]!.sender_email = "notification-bot@zulip.com";
        });
        await open_list(app, 1);
        expect(label()).toBe("View read receipts");
        expect(list()!.textContent).toBe(
            "Read receipts are not available for Notification Bot messages.",
        );
        expect(app.actions.calls).not.toContainEqual(["get_read_receipts", 1]);
        app.dispose();
    });

    it("moves between the menu and the names with the arrow keys", async () => {
        const app = await render_feed(read_by([8, 12]));
        await open_menu(app, 2);
        item()!.focus();
        press("ArrowRight", {}, item()!);
        await settle();
        expect(document.activeElement).toBe(readers()[0]);
        press("ArrowDown", {}, document.activeElement!);
        expect(document.activeElement).toBe(readers()[1]);
        // The menu's own items are not among the names.
        press("ArrowDown", {}, document.activeElement!);
        expect(document.activeElement).toBe(readers()[0]);
        press("ArrowLeft", {altKey: true}, document.activeElement!);
        await settle();
        expect(list()).not.toBeNull();
        press("ArrowLeft", {}, document.activeElement!);
        await settle();
        expect(list()).toBeNull();
        expect(document.activeElement).toBe(item());
        item()!.click();
        await settle();
        press("Escape", {}, document.activeElement!);
        await settle();
        // Only the names close.
        expect(list()).toBeNull();
        expect(menu()).not.toBeNull();
        expect(document.activeElement).toBe(item());
        app.dispose();
    });

    it("opens and closes with Shift+V", async () => {
        const app = await render_feed(read_by([8]));
        press("V", {shiftKey: true});
        await settle();
        expect(names()).toEqual(["King Hamlet"]);
        expect(document.activeElement).toBe(readers()[0]);
        for (const close of ["V", "Escape"]) {
            press(close, {shiftKey: close === "V"}, document.activeElement!);
            await settle();
            expect(menu()).toBeNull();
            expect(list()).toBeNull();
            press("V", {shiftKey: true});
            await settle();
            expect(names()).toEqual(["King Hamlet"]);
        }
        app.dispose();
    });

    it("focuses the names once they are there", async () => {
        const receipts = Promise.withResolvers<number[]>();
        const app = await render_feed({get_read_receipts: async () => receipts.promise});
        subscribe(app, [8, 11, 12]);
        press("V", {shiftKey: true});
        await settle();
        expect(document.activeElement).toBe(list());
        receipts.resolve([8, 12]);
        await settle();
        expect(document.activeElement).toBe(readers()[0]);
        app.dispose();
    });

    it("says with Shift+V that the organization disables them", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.realm.realm_enable_read_receipts = false;
        });
        row(app, 1).click();
        flush();
        press("V", {shiftKey: true});
        await settle();
        expect(menu()).toBeNull();
        expect(hotkey_feedback(app.state).current()).toMatchObject({
            kind: "failed",
            text: "Read receipts are disabled for this organization.",
        });
        expect(app.actions.calls).not.toContainEqual(["get_read_receipts", 1]);
        app.dispose();
    });

    it("opens a reader's user card in place of the menu", async () => {
        const app = await render_feed(read_by([8, 12]));
        await open_list(app, 1);
        readers()[1]!.click();
        await settle();
        expect(menu()).toBeNull();
        const card = document.querySelector<HTMLElement>(".user-card")!;
        expect(is_popover_open(card)).toBe(true);
        expect(card.querySelector(".user-card-name")!.textContent).toBe(
            "Othello, the Moor of Venice",
        );
        press("Escape", {}, card);
        await settle();
        expect(document.activeElement).toBe(control(app, 1, "menu"));
        app.dispose();
    });
});
