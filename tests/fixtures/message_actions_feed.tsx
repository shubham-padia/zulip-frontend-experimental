// A topic feed of two messages for the message actions tests, and
// helpers to find its parts and press keys.

import {flush} from "solid-js";
import {vi} from "vitest";

import {MessageFeed} from "../../src/message_feed/message_feed.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover} from "../../src/popovers/popover_state.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";

import {make_app_state} from "./app_state.ts";
import {make_user_group} from "./example_group.ts";
import {make_channel_message} from "./example_message.ts";
import {install_fake_layout} from "./fake_layout.ts";
import {make_feed_state} from "./feed_state.ts";
import {stub_popover_api} from "./popover.ts";
import type {RenderedApp} from "./render_with_app.tsx";
import {render_with_app} from "./render_with_app.tsx";

export const narrow: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};

export function setup_feed_environment(): void {
    install_fake_layout();
    stub_popover_api();
    Element.prototype.scrollIntoView = vi.fn();
}

export function clean_up_feed_environment(): void {
    document.documentElement.classList.remove("keyboard-used", "pointer-used");
    close_popover();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
    localStorage.clear();
    window.history.replaceState(null, "");
}

export async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
}

// Hamlet's message 1, then Iago's own message 2, sent just now. Iago
// is a member who may delete his own messages.
export function make_state(): AppState {
    const now = Math.floor(Date.now() / 1000);
    const base = make_app_state({
        user_groups: {
            14: make_user_group({id: 14, name: "role:members", members: [8, 11]}),
            15: make_user_group({id: 15, name: "role:everyone", direct_subgroup_ids: [14]}),
        },
        realm: {
            ...make_app_state().realm,
            server_emoji_data_url: `/emoji-${Math.random()}.json`,
        },
    });
    return make_feed_state(
        narrow,
        [
            make_channel_message({id: 1, sender_id: 8, timestamp: now - 60, content: "<p>Hi</p>"}),
            make_channel_message({id: 2, sender_id: 11, timestamp: now - 10, content: "<p>Me</p>"}),
        ],
        {state: base},
    );
}

export async function render_feed(actions: Partial<AppActions> = {}): Promise<RenderedApp> {
    // The feed loads its dialogs apart from its own code. Once loaded,
    // they are there as soon as the feed asks for them.
    await import("../../src/message_feed/feed_dialogs.tsx");
    const app = render_with_app(
        () => (
            <>
                <MessageFeed narrow={narrow} />
                <PopoverLayer />
            </>
        ),
        {
            state: make_state(),
            actions,
        },
    );
    await settle();
    return app;
}

export function row(app: RenderedApp, id: number): HTMLElement {
    return app.container.querySelector<HTMLElement>(
        `.message-row[data-message-id="${CSS.escape(String(id))}"]`,
    )!;
}

export function control(app: RenderedApp, id: number, name: string): HTMLButtonElement {
    return row(app, id).querySelector<HTMLButtonElement>(`.message-control-${name}`)!;
}

export function menu(): HTMLElement | null {
    return document.querySelector<HTMLElement>(".message-menu");
}

// The message whose menu is open.
export function menu_message_id(): string | undefined {
    return menu()?.querySelector<HTMLElement>("[data-message-id]")?.dataset["messageId"];
}

export function menu_labels(): string[] {
    return [...document.querySelectorAll(".popover-menu-item-label")].map(
        (label) => label.textContent,
    );
}

export function press(
    key: string,
    init: KeyboardEventInit = {},
    target: EventTarget = document.body,
): void {
    target.dispatchEvent(
        new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init}),
    );
    flush();
}
