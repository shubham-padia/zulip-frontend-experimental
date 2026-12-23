import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {read_receipt_users} from "../../src/message_actions/read_receipts.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";
import {
    clean_up_feed_environment,
    control,
    menu_labels,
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

function dialog(): HTMLDialogElement | null {
    return document.querySelector<HTMLDialogElement>(".read-receipts");
}

function info(): string | undefined {
    return dialog()?.querySelector(".read-receipts-info")?.textContent;
}

function names(): string[] {
    return [...document.querySelectorAll(".read-receipts-name")].map((name) => name.textContent);
}

function open_from_menu(app: Awaited<ReturnType<typeof render_feed>>, id: number): void {
    control(app, id, "menu").click();
    flush();
    document.querySelector<HTMLButtonElement>(".message-menu-read_receipts")!.click();
    flush();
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

describe("read receipts dialog", () => {
    it("opens from the message actions menu and lists who read it", async () => {
        const receipts = Promise.withResolvers<number[]>();
        const app = await render_feed({get_read_receipts: async () => receipts.promise});
        open_from_menu(app, 1);
        expect(document.querySelector(".message-menu")).toBeNull();
        expect(dialog()!.open).toBe(true);
        expect(dialog()!.querySelector(".dialog-title")!.textContent).toBe("Read receipts");
        expect(dialog()!.querySelector(".loading-indicator")).not.toBeNull();
        receipts.resolve([12, 8, 11]);
        await settle();
        expect(dialog()!.querySelector(".loading-indicator")).toBeNull();
        expect(info()).toBe("This message has been read by 3 people:");
        expect(dialog()!.querySelector<HTMLAnchorElement>(".read-receipts-help-link")!.href).toBe(
            "http://localhost:9991/help/read-receipts",
        );
        expect(names()).toEqual(["Iago", "King Hamlet", "Othello, the Moor of Venice"]);
        app.update((draft) => {
            draft.users[8]!.full_name = "Prince Hamlet";
        });
        expect(names()).toEqual(["Iago", "Othello, the Moor of Venice", "Prince Hamlet"]);
        dialog()!.querySelector<HTMLButtonElement>(".dialog-close")!.click();
        flush();
        expect(dialog()).toBeNull();
        // The menu is gone, so the focus goes to the button that opens it.
        await settle();
        expect(document.activeElement).toBe(
            app.container.querySelector(
                ':scope .message-row[data-message-id="1"] .message-control-menu',
            ),
        );
        app.dispose();
    });

    it("says when one person or no one has read the message", async () => {
        let user_ids: number[] = [];
        const app = await render_feed({
            async get_read_receipts() {
                await Promise.resolve();
                return user_ids;
            },
        });
        open_from_menu(app, 1);
        await settle();
        expect(info()).toBe("No one has read this message yet.");
        expect(document.querySelector(".read-receipts-list")).toBeNull();
        dialog()!.dispatchEvent(new Event("cancel", {cancelable: true}));
        flush();
        expect(dialog()).toBeNull();
        user_ids = [8];
        open_from_menu(app, 1);
        await settle();
        expect(info()).toBe("This message has been read by 1 person:");
        app.dispose();
    });

    it("refreshes every minute while open", async () => {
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
        open_from_menu(app, 2);
        await settle();
        expect(names()).toEqual(["King Hamlet"]);
        user_ids = [8, 12];
        vi.advanceTimersByTime(60_000);
        await settle();
        expect(names()).toEqual(["King Hamlet", "Othello, the Moor of Venice"]);
        expect(calls).toEqual([2, 2]);
        dialog()!.querySelector<HTMLButtonElement>(".dialog-close")!.click();
        flush();
        vi.advanceTimersByTime(60_000);
        await settle();
        expect(calls).toEqual([2, 2]);
        app.dispose();
    });

    it("shows a failure, and keeps the list it has", async () => {
        vi.useFakeTimers({toFake: ["setInterval", "clearInterval"]});
        let fail = true;
        const app = await render_feed({
            async get_read_receipts() {
                await Promise.resolve();
                if (fail) {
                    throw new ApiError({
                        msg: "Invalid message(s)",
                        code: "BAD_REQUEST",
                        http_status: 400,
                    });
                }
                return [8];
            },
        });
        open_from_menu(app, 1);
        await settle();
        expect(dialog()!.querySelector(".read-receipts-error")!.textContent).toBe(
            "Failed to load read receipts.Invalid message(s)",
        );
        expect(dialog()!.querySelector(".loading-indicator")).toBeNull();
        fail = false;
        vi.advanceTimersByTime(60_000);
        await settle();
        expect(dialog()!.querySelector(".read-receipts-error")).toBeNull();
        expect(names()).toEqual(["King Hamlet"]);
        fail = true;
        vi.advanceTimersByTime(60_000);
        await settle();
        expect(dialog()!.querySelector(".load-error-detail")!.textContent).toBe(
            "Invalid message(s)",
        );
        expect(names()).toEqual(["King Hamlet"]);
        app.dispose();
    });

    it("leaves out the technical text of a server that fails", async () => {
        const app = await render_feed({
            async get_read_receipts() {
                await Promise.resolve();
                throw new ApiError({
                    msg: "Internal Server Error",
                    code: "BAD_RESPONSE",
                    http_status: 500,
                });
            },
        });
        open_from_menu(app, 1);
        await settle();
        expect(dialog()!.querySelector(".read-receipts-error")!.textContent).toBe(
            "Failed to load read receipts.",
        );
        app.dispose();
    });

    it("follows the organization's setting, live", async () => {
        const app = await render_feed();
        control(app, 1, "menu").click();
        flush();
        expect(menu_labels()).toContain("View read receipts");
        app.update((draft) => {
            draft.realm.realm_enable_read_receipts = false;
        });
        expect(menu_labels()).not.toContain("View read receipts");
        app.update((draft) => {
            draft.realm.realm_enable_read_receipts = true;
        });
        document.querySelector<HTMLButtonElement>(".message-menu-read_receipts")!.click();
        await settle();
        expect(info()).toBe("No one has read this message yet.");
        app.update((draft) => {
            draft.realm.realm_enable_read_receipts = false;
        });
        expect(dialog()!.querySelector(".read-receipts-error")!.textContent).toBe(
            "Read receipts are disabled for this organization.",
        );
        app.dispose();
    });

    it("has no receipts for Notification Bot's messages", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.messages[1]!.sender_email = "notification-bot@zulip.com";
        });
        open_from_menu(app, 1);
        await settle();
        expect(info()).toBe("Read receipts are not available for Notification Bot messages.");
        expect(app.actions.calls).not.toContainEqual(["get_read_receipts", 1]);
        app.dispose();
    });

    it("toggles with Shift+V", async () => {
        const app = await render_feed();
        press("V", {shiftKey: true});
        await settle();
        expect(dialog()).not.toBeNull();
        expect(app.actions.calls).toContainEqual(["get_read_receipts", 2]);
        // The feed's shortcuts wait while it is open.
        press("i");
        expect(document.querySelector(".message-menu")).toBeNull();
        press("V", {shiftKey: true}, dialog()!.querySelector(".dialog-close")!);
        await settle();
        expect(dialog()).toBeNull();
        app.dispose();
    });

    it("opens with Shift+V while the organization disables them, to say so", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.realm.realm_enable_read_receipts = false;
        });
        row(app, 1).click();
        flush();
        press("V", {shiftKey: true});
        await settle();
        expect(dialog()!.querySelector(".read-receipts-error")!.textContent).toBe(
            "Read receipts are disabled for this organization.",
        );
        expect(app.actions.calls).not.toContainEqual(["get_read_receipts", 1]);
        app.dispose();
    });

    it("opens a person's user card in the dialog", async () => {
        const app = await render_feed({
            async get_read_receipts() {
                await Promise.resolve();
                return [8, 12];
            },
        });
        open_from_menu(app, 1);
        await settle();
        const person = dialog()!.querySelector<HTMLButtonElement>(
            ":scope [data-user-id='12'] .read-receipts-user",
        )!;
        person.click();
        await settle();
        const card = dialog()!.querySelector<HTMLElement>(".user-card")!;
        expect(is_popover_open(card)).toBe(true);
        expect(card.querySelector(".user-card-name")!.textContent).toBe(
            "Othello, the Moor of Venice",
        );
        expect(person.getAttribute("aria-expanded")).toBe("true");
        person.click();
        await settle();
        expect(dialog()!.querySelector(".user-card")).toBeNull();
        person.click();
        await settle();
        press("Escape", {}, dialog()!.querySelector(".user-card")!);
        await settle();
        expect(dialog()!.querySelector(".user-card")).toBeNull();
        expect(document.activeElement).toBe(person);
        expect(dialog()).not.toBeNull();
        app.dispose();
    });

    it("closes when the user goes to another view", async () => {
        const app = await render_feed();
        open_from_menu(app, 1);
        await settle();
        window.history.replaceState(null, "", "#inbox");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        flush();
        expect(dialog()).toBeNull();
        app.dispose();
    });
});
