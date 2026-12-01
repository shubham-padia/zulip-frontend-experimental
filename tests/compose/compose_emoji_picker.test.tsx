import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ComposeBox} from "../../src/compose/compose_box.tsx";
import {create_compose_emoji_picker} from "../../src/compose/compose_emoji_picker.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {server_emoji_data} from "../fixtures/emoji_data.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {stub_fetch_sequence} from "../fixtures/server_payloads.ts";

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    stub_popover_api();
});

afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
    localStorage.clear();
});

async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

type Setup = {app: RenderedApp; button: HTMLButtonElement; textarea: HTMLTextAreaElement};

async function setup(): Promise<Setup> {
    stub_fetch_sequence([[200, server_emoji_data]]);
    const base = make_app_state();
    const app = render_with_app(
        () => {
            const picker = create_compose_emoji_picker();
            return (
                <>
                    <ComposeBox
                        narrow={{kind: "dm", user_ids: [8]}}
                        on_emoji_button={picker.open}
                    />
                    {picker.view()}
                </>
            );
        },
        {
            state: make_app_state({
                realm: {
                    ...base.realm,
                    server_emoji_data_url: `/emoji-${Math.random()}.json`,
                    // A conversation the user may send to, whose
                    // message field is not disabled.
                    realm_direct_message_permission_group: {
                        direct_members: [11],
                        direct_subgroups: [],
                    },
                },
            }),
        },
    );
    await settle();
    return {
        app,
        button: app.container.querySelector<HTMLButtonElement>(".compose-emoji-button")!,
        textarea: app.container.querySelector<HTMLTextAreaElement>(".compose-textarea")!,
    };
}

// The picker goes to the end of the page.
function picker(): HTMLElement | null {
    return document.querySelector('[role="dialog"][aria-label="Emoji picker"]');
}

async function open(button: HTMLButtonElement): Promise<void> {
    button.click();
    await settle();
}

describe("compose emoji picker", () => {
    it("inserts the picked emoji's syntax and closes", async () => {
        const {app, button, textarea} = await setup();
        textarea.value = "Hello";
        textarea.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        await open(button);
        expect(picker()).not.toBeNull();
        const smile = document.querySelector<HTMLElement>(
            '.compose-emoji-picker [aria-label="smile"]',
        )!;
        smile.click();
        flush();
        expect(picker()).toBeNull();
        expect(textarea.value).toBe("Hello :smile: ");
        expect(document.activeElement).toBe(textarea);
        app.dispose();
    });

    it("closes on Escape back to the button, and on a second press", async () => {
        const {app, button} = await setup();
        await open(button);
        const filter = picker()!.querySelector("input")!;
        filter.dispatchEvent(
            new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true}),
        );
        flush();
        expect(picker()).toBeNull();
        expect(document.activeElement).toBe(button);
        // The compose box stays open.
        expect(app.container.querySelector(".compose-textarea")).not.toBeNull();

        await open(button);
        expect(picker()).not.toBeNull();
        button.dispatchEvent(new Event("pointerdown", {bubbles: true}));
        flush();
        expect(picker()).toBeNull();
        await open(button);
        expect(picker()).toBeNull();
        await open(button);
        expect(picker()).not.toBeNull();
        app.dispose();
    });
});
