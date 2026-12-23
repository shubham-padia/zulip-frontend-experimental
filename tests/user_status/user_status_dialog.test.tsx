import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import type {UserStatusUpdate} from "../../src/api/users.ts";
import {UserStatusDialog, user_status_overlay} from "../../src/user_status/user_status_dialog.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import {server_emoji_data} from "../fixtures/emoji_data.ts";
import {text_with_emoji} from "../fixtures/emoji_text.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {stub_fetch_sequence} from "../fixtures/server_payloads.ts";

beforeEach(() => {
    stub_dialog_api();
});

// With the emoji of Zulip's suggested statuses.
const emoji_data = {
    code_to_names: {
        ...server_emoji_data.code_to_names,
        "1f4c5": ["calendar"],
        "1f68c": ["bus", "school_bus"],
        "1f915": ["hurt", "head_bandage", "injured"],
        "1f334": ["palm_tree"],
        "1f3e0": ["house"],
        "1f3e2": ["office"],
    },
};

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

async function open_dialog(
    options: {
        status?: {text?: string; emoji?: {emoji_name: string; emoji_code: string}};
        update_user_status?: (status: UserStatusUpdate) => Promise<void>;
    } = {},
): Promise<RenderedApp> {
    stub_fetch_sequence([[200, emoji_data]]);
    const base = make_app_state();
    const state = make_app_state({
        realm: {...base.realm, server_emoji_data_url: `/emoji-${Math.random()}.json`},
    });
    if (options.status?.text !== undefined) {
        state.user_status_texts[11] = options.status.text;
    }
    if (options.status?.emoji !== undefined) {
        state.user_status_emoji[11] = {...options.status.emoji, reaction_type: "unicode_emoji"};
    }
    const app = render_with_app(() => <UserStatusDialog />, {
        state,
        ...(options.update_user_status !== undefined && {
            actions: {update_user_status: options.update_user_status},
        }),
    });
    rendered = app;
    user_status_overlay(app.state).set_open(true);
    flush();
    await settle();
    return app;
}

function is_open(): boolean {
    return document.querySelector(".user-status-dialog") !== null;
}

function dialog(): HTMLDialogElement {
    return document.querySelector<HTMLDialogElement>(".user-status-dialog")!;
}

function input(): HTMLInputElement {
    return dialog().querySelector<HTMLInputElement>(".user-status-input")!;
}

function save_button(): HTMLButtonElement {
    return dialog().querySelector<HTMLButtonElement>(".dialog-submit")!;
}

function type(text: string): void {
    input().value = text;
    input().dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

function options(): HTMLButtonElement[] {
    return [...dialog().querySelectorAll<HTMLButtonElement>(".user-status-option")];
}

function press(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init});
    target.dispatchEvent(event);
    flush();
    return event;
}

describe("UserStatusDialog", () => {
    it("opens with the user's status, and Save off until it changes", async () => {
        const app = await open_dialog({
            status: {text: "Out sick", emoji: {emoji_name: "hurt", emoji_code: "1f915"}},
        });
        expect(is_open()).toBe(true);
        expect(dialog().getAttribute("aria-labelledby")).toBe(
            dialog().querySelector(".dialog-title")!.id,
        );
        expect(input().value).toBe("Out sick");
        expect(input().maxLength).toBe(60);
        expect(input().placeholder).toBe("Your status");
        expect(document.activeElement).toBe(input());
        expect(text_with_emoji(dialog().querySelector(".user-status-emoji-button")!)).toBe("🤕");
        expect(save_button().disabled).toBe(true);

        // Spaces around the text change nothing.
        type("  Out sick ");
        expect(save_button().disabled).toBe(true);
        type("Out sick today");
        expect(save_button().disabled).toBe(false);
        save_button().click();
        await settle();
        expect(app.actions.calls).toEqual([
            [
                "update_user_status",
                {
                    status_text: "Out sick today",
                    emoji_name: "hurt",
                    emoji_code: "1f915",
                    reaction_type: "unicode_emoji",
                },
            ],
        ]);
        expect(is_open()).toBe(false);
    });

    it("offers Zulip's suggested statuses, which fill the status", async () => {
        const app = await open_dialog();
        expect(options().map((option) => text_with_emoji(option))).toEqual([
            "🛠Busy",
            "📅In a meeting",
            "🚌Commuting",
            "🤕Out sick",
            "🌴Vacationing",
            "🏠Working remotely",
            "🏢At the office",
        ]);
        options()[1]!.click();
        flush();
        expect(input().value).toBe("In a meeting");
        expect(text_with_emoji(dialog().querySelector(".user-status-emoji-button")!)).toBe("📅");

        // The form submits on Enter in the text field.
        input().form!.requestSubmit();
        await settle();
        expect(app.actions.calls).toEqual([
            [
                "update_user_status",
                {
                    status_text: "In a meeting",
                    emoji_name: "calendar",
                    emoji_code: "1f4c5",
                    reaction_type: "unicode_emoji",
                },
            ],
        ]);
    });

    it("closes on Enter when nothing has changed", async () => {
        const app = await open_dialog();
        press(input(), "Enter");
        expect(document.querySelector("dialog")).toBeNull();
        expect(app.actions.calls).toEqual([]);
    });

    it("shows the status as others will see it, following the form", async () => {
        await open_dialog();
        const preview = dialog().querySelector(".user-status-preview")!;
        const name = preview.querySelector(".user-status-preview-name")!;
        const status = preview.querySelector(".user-status-preview-status")!;
        expect(text_with_emoji(name)).toBe("Iago");
        expect(status.textContent).toBe("");
        options()[2]!.click();
        flush();
        expect(text_with_emoji(name)).toBe("Iago🚌");
        expect(status.textContent).toBe("Commuting");
        type("Commuting until 10");
        expect(status.textContent).toBe("Commuting until 10");
    });

    it("marks the suggestion that the form has", async () => {
        await open_dialog({
            status: {text: "Out sick", emoji: {emoji_name: "hurt", emoji_code: "1f915"}},
        });
        const chosen = (): string[] =>
            options()
                .filter((option) => option.getAttribute("aria-pressed") === "true")
                .map((option) => text_with_emoji(option));
        expect(chosen()).toEqual(["🤕Out sick"]);
        options()[4]!.click();
        flush();
        expect(chosen()).toEqual(["🌴Vacationing"]);
        type("Vacationing in Verona");
        expect(chosen()).toEqual([]);
    });

    it("moves between the text field and the suggestions with the arrow keys", async () => {
        await open_dialog();
        // 0 is the text field. Up and Down keep to a column.
        const moves: [string, number][] = [
            ["ArrowDown", 1],
            ["ArrowDown", 3],
            ["ArrowDown", 5],
            ["ArrowDown", 7],
            ["ArrowDown", 0],
            ["ArrowUp", 7],
            ["ArrowUp", 5],
            ["ArrowRight", 6],
            ["ArrowRight", 7],
            ["ArrowLeft", 6],
            ["ArrowUp", 4],
            ["ArrowUp", 2],
            ["ArrowUp", 0],
        ];
        for (const [key, index] of moves) {
            press(document.activeElement!, key);
            expect(document.activeElement).toBe([input(), ...options()][index]);
        }
        // There, the side keys move the cursor.
        expect(press(input(), "ArrowRight").defaultPrevented).toBe(false);
        expect(document.activeElement).toBe(input());
    });

    it("empties the form with the button in the field", async () => {
        const app = await open_dialog({
            status: {text: "Commuting", emoji: {emoji_name: "bus", emoji_code: "1f68c"}},
        });
        dialog().querySelector<HTMLButtonElement>(".user-status-empty")!.click();
        flush();
        expect(input().value).toBe("");
        expect(dialog().querySelector(".user-status-empty")).toBeNull();
        expect(dialog().querySelector(".user-status-emoji-placeholder")).not.toBeNull();
        expect(document.activeElement).toBe(input());
        save_button().click();
        await settle();
        expect(app.actions.calls).toEqual([
            [
                "update_user_status",
                {status_text: "", emoji_name: "", emoji_code: "", reaction_type: "unicode_emoji"},
            ],
        ]);
    });

    it("clears a status that is set at once, with Clear status", async () => {
        const app = await open_dialog({status: {text: "Commuting"}});
        dialog().querySelector<HTMLButtonElement>(".user-status-clear")!.click();
        await settle();
        expect(app.actions.calls).toEqual([
            [
                "update_user_status",
                {status_text: "", emoji_name: "", emoji_code: "", reaction_type: "unicode_emoji"},
            ],
        ]);
        expect(is_open()).toBe(false);
    });

    it("offers Clear status only when a status is set", async () => {
        await open_dialog();
        type("Away");
        expect(dialog().querySelector(".user-status-clear")).toBeNull();
    });

    it("shows why the status could not be cleared, and stays open", async () => {
        await open_dialog({
            status: {text: "Commuting"},
            async update_user_status() {
                await Promise.resolve();
                throw new ApiError({msg: "Not now", code: "BAD_REQUEST", http_status: 400});
            },
        });
        dialog().querySelector<HTMLButtonElement>(".user-status-clear")!.click();
        await settle();
        expect(dialog().querySelector("[role=alert]")!.textContent).toBe("Not now");
        expect(is_open()).toBe(true);
    });

    it("picks the emoji with the emoji picker", async () => {
        await open_dialog();
        const button = dialog().querySelector<HTMLButtonElement>(".user-status-emoji-button")!;
        expect(button.getAttribute("aria-label")).toBe("Select emoji");
        button.click();
        await settle();
        expect(button.getAttribute("aria-expanded")).toBe("true");
        const picker = dialog().querySelector(":scope .user-status-emoji-picker .emoji-picker")!;
        picker.querySelector<HTMLButtonElement>("[aria-label='octopus']")!.click();
        flush();
        expect(dialog().querySelector(".emoji-picker")).toBeNull();
        expect(text_with_emoji(button)).toBe("🐙");
        expect(save_button().disabled).toBe(false);

        // Esc closes the picker, not the dialog.
        button.click();
        flush();
        press(dialog().querySelector(":scope .emoji-picker input")!, "Escape");
        expect(dialog().querySelector(".emoji-picker")).toBeNull();
        expect(is_open()).toBe(true);
        expect(document.activeElement).toBe(button);
    });

    it("shows why the status could not be set, and stays open", async () => {
        await open_dialog({
            async update_user_status() {
                await Promise.resolve();
                throw new ApiError({
                    msg: "status_text is too long (limit: 60 characters)",
                    code: "BAD_REQUEST",
                    http_status: 400,
                });
            },
        });
        type("Away");
        save_button().click();
        await settle();
        expect(dialog().querySelector("[role=alert]")!.textContent).toBe(
            "status_text is too long (limit: 60 characters)",
        );
        expect(is_open()).toBe(true);
    });

    it("opens on Shift+Y, as in Zulip, but not while typing", async () => {
        const app = await open_dialog();
        user_status_overlay(app.state).set_open(false);
        flush();
        const text_field = document.createElement("input");
        document.body.append(text_field);
        text_field.focus();
        press(text_field, "Y", {shiftKey: true});
        expect(is_open()).toBe(false);

        text_field.blur();
        expect(press(document.body, "Y", {shiftKey: true}).defaultPrevented).toBe(true);
        expect(is_open()).toBe(true);
        await settle();
        expect(document.activeElement).toBe(input());
    });

    it("closes with Cancel, without a request", async () => {
        const app = await open_dialog();
        type("Away");
        dialog().querySelector<HTMLButtonElement>(".dialog-cancel")!.click();
        flush();
        expect(is_open()).toBe(false);
        expect(app.actions.calls).toEqual([]);

        // It opens again with the saved status, not the typed one.
        user_status_overlay(app.state).set_open(true);
        flush();
        expect(input().value).toBe("");
    });
});
