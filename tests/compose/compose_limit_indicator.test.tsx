import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ComposeBox} from "../../src/compose/compose_box.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let cleanup: (() => void) | undefined;

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    stub_popover_api();
});

afterEach(() => {
    cleanup?.();
    cleanup = undefined;
});

function mount(max_message_length: number): RenderedApp {
    const state = make_app_state();
    state.realm.max_message_length = max_message_length;
    const app = render_with_app(
        () => <ComposeBox narrow={{kind: "topic", channel_id: 9, topic: "lunch"}} />,
        {state},
    );
    cleanup = app.dispose;
    app.container.querySelector<HTMLButtonElement>(".compose-reply-button")?.click();
    flush();
    return app;
}

function textarea(app: RenderedApp): HTMLTextAreaElement {
    return app.container.querySelector<HTMLTextAreaElement>(".compose-textarea")!;
}

function type(field: HTMLTextAreaElement, text: string): void {
    field.value = text;
    field.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

function send(app: RenderedApp): void {
    textarea(app).dispatchEvent(
        new KeyboardEvent("keydown", {key: "Enter", ctrlKey: true, bubbles: true}),
    );
    flush();
}

describe("message length indicator", () => {
    it("counts down near the limit and stops sending over it", () => {
        const app = mount(1000);
        const indicator = (): string | undefined =>
            app.container.querySelector(".compose-limit-indicator")?.textContent;
        const send_button = app.container.querySelector(".compose-send-button")!;
        type(textarea(app), "a".repeat(50));
        expect(indicator()).toBeUndefined();
        type(textarea(app), "a".repeat(150));
        expect(indicator()).toBe("850");
        expect(send_button.classList.contains("compose-send-button-disabled")).toBe(false);
        const field = app.container.querySelector(".compose-content-field")!;
        expect(field.classList.contains("compose-approaching-limit")).toBe(true);
        type(textarea(app), "a".repeat(1001));
        expect(indicator()).toBe("-1");
        expect(
            app.container.querySelector<HTMLElement>(".compose-limit-indicator")?.dataset[
                "tooltip"
            ],
        ).toMatch(/^Maximum message length: [\d,]+ characters$/);
        expect(
            app.container
                .querySelector(".compose-limit-indicator")
                ?.classList.contains("compose-limit-indicator-over"),
        ).toBe(true);
        expect(send_button.classList.contains("compose-send-button-disabled")).toBe(true);
        expect(field.classList.contains("compose-over-limit")).toBe(true);
        expect(field.classList.contains("compose-approaching-limit")).toBe(false);
        send(app);
        expect(app.actions.calls.filter(([name]) => name === "send_message")).toEqual([]);
    });

    it("shows Send as disabled while the message is empty, as Zulip", () => {
        const app = mount(1000);
        const send_button = app.container.querySelector<HTMLElement>(".compose-send-button")!;
        type(textarea(app), "");
        expect(send_button.classList.contains("compose-send-button-disabled")).toBe(true);
        expect(send_button.dataset["tooltip"]).toBe("Compose a message.");
        expect(send_button.dataset["tooltipHotkey"]).toBeUndefined();
        type(textarea(app), "  \n ");
        expect(send_button.classList.contains("compose-send-button-disabled")).toBe(true);
        type(textarea(app), "hi");
        expect(send_button.classList.contains("compose-send-button-disabled")).toBe(false);
        expect(send_button.dataset["tooltip"]).toBe("Send");
    });

    it("names the key that sends in Send's tooltip, or why it is disabled", () => {
        const app = mount(10);
        const send_button = app.container.querySelector<HTMLElement>(".compose-send-button")!;
        type(textarea(app), "hi");
        app.update((draft) => {
            draft.user_settings.enter_sends = true;
        });
        expect(send_button.dataset["tooltipHotkey"]).toBe("Enter");
        app.update((draft) => {
            draft.user_settings.enter_sends = false;
        });
        expect(send_button.dataset["tooltipHotkey"]).toBe("Ctrl Enter");
        type(textarea(app), "a".repeat(11));
        expect(send_button.dataset["tooltip"]).toBe(
            "Message length shouldn't be greater than 10 characters.",
        );
        expect(send_button.dataset["tooltipHotkey"]).toBeUndefined();
    });
});
