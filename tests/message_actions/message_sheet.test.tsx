import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {AppActions, AppState} from "../../src/state/types.ts";
import {server_emoji_data} from "../fixtures/emoji_data.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {set_window_width, stub_media_queries} from "../fixtures/media_query.ts";
import {
    clean_up_feed_environment,
    control,
    menu,
    menu_labels,
    press,
    render_feed,
    row,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {stub_fetch_sequence} from "../fixtures/server_payloads.ts";

let app: RenderedApp | undefined;

beforeEach(() => {
    setup_feed_environment();
    stub_media_queries(390);
});

afterEach(() => {
    app?.dispose();
    app = undefined;
    clean_up_feed_environment();
});

async function render(actions: Partial<AppActions> = {}): Promise<RenderedApp> {
    stub_fetch_sequence([[200, server_emoji_data]]);
    app = await render_feed(actions);
    return app;
}

async function open(rendered: RenderedApp, id: number): Promise<HTMLElement> {
    control(rendered, id, "menu").click();
    await settle();
    return menu()!;
}

function names(sheet: HTMLElement, selector: string): string[] {
    return [...sheet.querySelectorAll(selector)].map(
        (element) => element.getAttribute("aria-label") ?? element.textContent,
    );
}

function reactions(sheet: HTMLElement): HTMLButtonElement[] {
    return [...sheet.querySelectorAll<HTMLButtonElement>("[role=menuitemcheckbox]")];
}

describe("the message actions on a phone", () => {
    it("shows the message, four large buttons and the rest as cards", async () => {
        const sheet = await open(await render(), 2);
        expect(sheet.classList).toContain("popover-sheet");
        expect(sheet.getAttribute("role")).toBe("menu");
        expect(sheet.querySelector(".message-actions-sheet-quote-name")!.textContent).toBe("Iago");
        expect(sheet.querySelector(".message-actions-sheet-quote-text")!.textContent).toBe("Me");
        const buttons = [...sheet.querySelectorAll(".message-actions-sheet-button")];
        expect(buttons.map((button) => button.textContent)).toEqual([
            "Quote",
            "Forward",
            "Star",
            "Copy link",
        ]);
        expect(names(sheet, ".message-actions-sheet-button")).toEqual([
            "Quote message",
            "Forward message",
            "Star message",
            "Copy link to message",
        ]);
        const cards = [...sheet.querySelectorAll<HTMLElement>(".message-actions-sheet-card")];
        expect(cards.map((card) => names(card, "[role=menuitem]"))).toEqual([
            [
                "Edit message",
                "Move messages",
                "Mark as unread from here",
                "Remind me about this",
                "Collapse message",
            ],
            ["No one has read this message yet.", "Delete message"],
        ]);
    });

    it("has everything that the menu of a computer has", async () => {
        const rendered = await render();
        const changes: ((draft: AppState) => void)[] = [
            () => undefined,
            (draft) => {
                draft.messages[1]!.is_me_message = true;
                draft.messages[2]!.is_me_message = true;
            },
            (draft) => {
                draft.archived_channels[9] = make_channel({stream_id: 9});
            },
            (draft) => {
                draft.is_spectator = true;
            },
        ];
        for (const change of changes) {
            rendered.update(change);
            for (const id of [1, 2]) {
                set_window_width(1024);
                await open(rendered, id);
                const items = menu_labels();
                expect(items.length).toBeGreaterThan(0);
                press("Escape", {}, menu()!);
                set_window_width(390);
                const sheet = await open(rendered, id);
                expect(names(sheet, "[role=menuitem]")).toEqual(expect.arrayContaining(items));
                press("Escape", {}, sheet);
            }
        }
    });

    it("shows who has read the message below their number", async () => {
        const rendered = await render({
            async get_read_receipts() {
                await Promise.resolve();
                return [8];
            },
        });
        rendered.update((draft) => {
            draft.channel_subscribers[9] = {status: "loaded", subscribed: {8: true, 11: true}};
        });
        const sheet = await open(rendered, 2);
        const item = sheet.querySelector<HTMLElement>(".message-menu-read_receipts")!;
        expect(item.textContent).toBe("Read by 1 of 1");
        expect(sheet.querySelector(".readers-pictures")).toBeNull();
        item.click();
        await settle();
        const readers = sheet.querySelector<HTMLElement>(".readers-below")!;
        expect(item.nextElementSibling).toBe(readers);
        expect(readers.getAttribute("aria-label")).toBe("Read by 1 of 1");
        expect(names(readers, ".reader")).toEqual(["King Hamlet"]);
        item.click();
        await settle();
        expect(sheet.querySelector(".readers-below")).toBeNull();
    });

    it("reacts with a tap, and takes back a reaction that is marked", async () => {
        const rendered = await render();
        rendered.update((draft) => {
            draft.messages[1]!.reactions = [
                {
                    emoji_name: "tada",
                    emoji_code: "1f389",
                    reaction_type: "unicode_emoji",
                    user_id: 11,
                },
            ];
        });
        let sheet = await open(rendered, 1);
        const marked = reactions(sheet).filter(
            (button) => button.getAttribute("aria-checked") === "true",
        );
        expect(marked.map((button) => button.getAttribute("aria-label"))).toEqual(["tada"]);
        marked[0]!.click();
        await settle();
        expect(menu()).toBeNull();
        sheet = await open(rendered, 1);
        const unmarked = reactions(sheet).find(
            (button) => button.getAttribute("aria-checked") === "false",
        )!;
        unmarked.click();
        await settle();
        expect(
            rendered.actions.calls
                .filter(([name]) => name === "toggle_reaction")
                .map(([, id, reaction]) => [id, reaction]),
        ).toEqual([
            [1, {emoji_name: "tada", emoji_code: "1f389", reaction_type: "unicode_emoji"}],
            [1, expect.objectContaining({reaction_type: "unicode_emoji"})],
        ]);
    });

    it("opens the whole picker with the last button", async () => {
        const sheet = await open(await render(), 1);
        sheet.querySelector<HTMLButtonElement>(".message-menu-react")!.click();
        await settle();
        expect(menu()).toBeNull();
        expect(document.querySelector(".message-reaction-picker .emoji-picker")).not.toBeNull();
    });

    it("offers no reactions in an archived channel", async () => {
        const rendered = await render();
        rendered.update((draft) => {
            draft.archived_channels[9] = make_channel({stream_id: 9});
        });
        const sheet = await open(rendered, 1);
        expect(sheet.querySelector(".message-actions-sheet-reactions")).toBeNull();
    });

    it("stars and unstars", async () => {
        const rendered = await render();
        let sheet = await open(rendered, 1);
        sheet.querySelector<HTMLButtonElement>(".message-menu-star")!.click();
        await settle();
        expect(menu()).toBeNull();
        expect(rendered.actions.calls).toContainEqual(["toggle_starred", 1]);
        rendered.update((draft) => {
            draft.messages[1]!.is_starred = true;
        });
        sheet = await open(rendered, 1);
        const star = sheet.querySelector<HTMLButtonElement>(".message-menu-star")!;
        expect(star.textContent).toBe("Unstar");
        expect(star.getAttribute("aria-label")).toBe("Unstar message");
    });

    it("keeps the name and the text of a muted user to itself", async () => {
        const rendered = await render();
        rendered.update((draft) => {
            draft.muted_users[8] = 1_764_000_000;
        });
        const sheet = await open(rendered, 1);
        expect(sheet.querySelector(".message-actions-sheet-quote")!.textContent).toBe(
            "Message from a muted user.",
        );
    });

    it("moves with all arrow keys", async () => {
        const sheet = await open(await render(), 1);
        const move = (key: string): string | null => {
            press(key, {}, document.activeElement!);
            return document.activeElement!.getAttribute("aria-label");
        };
        const buttons = names(sheet, ".message-actions-sheet-button");
        sheet.querySelector<HTMLElement>(".message-menu-quote")!.focus();
        expect(move("ArrowRight")).toBe(buttons[1]);
        expect(move("ArrowDown")).toBe(buttons[2]);
        expect(move("ArrowLeft")).toBe(buttons[1]);
        expect(move("Home")).toBe(reactions(sheet)[0]!.getAttribute("aria-label"));
    });

    it("asks before deleting, in the sheet", async () => {
        const sheet = await open(await render(), 2);
        sheet.querySelector<HTMLButtonElement>(".message-menu-delete")!.click();
        await settle();
        expect(menu()).toBe(sheet);
        expect(sheet.querySelector(".popover-confirm-question")!.textContent).toBe(
            "Delete message?",
        );
    });

    it("shows no controls after a tap, which the sheet has", async () => {
        const rendered = await render();
        const tap = (): void => {
            const content = row(rendered, 1).querySelector(".message-content")!;
            content.dispatchEvent(
                new PointerEvent("pointerdown", {bubbles: true, pointerType: "touch"}),
            );
            content.dispatchEvent(new MouseEvent("click", {bubbles: true, detail: 1}));
            flush();
        };
        tap();
        expect(row(rendered, 1).classList).not.toContain("message-row-touch-controls");
        set_window_width(1024);
        tap();
        expect(row(rendered, 1).classList).toContain("message-row-touch-controls");
        vi.restoreAllMocks();
    });
});
