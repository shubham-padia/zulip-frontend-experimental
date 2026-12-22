import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it} from "vitest";

import {UserCardTrigger} from "../../src/popovers/user_card_trigger.tsx";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";

let app: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    app?.dispose();
    app = undefined;
});

function render_trigger(state: AppState): {click: () => void; card_name: () => string | undefined} {
    app = render_with_app(
        () => (
            <dialog open>
                <UserCardTrigger user_id={8}>King Hamlet</UserCardTrigger>
            </dialog>
        ),
        {state},
    );
    const {container} = app;
    return {
        click() {
            container.querySelector<HTMLElement>("[data-user-id='8']")!.click();
            flush();
        },
        // In the dialog, as what is outside a modal one is inert.
        card_name: () =>
            container.querySelector(":scope dialog .user-card-name")?.textContent ?? undefined,
    };
}

it("opens and closes a user's card inside the dialog that names them", () => {
    const {click, card_name} = render_trigger(make_app_state());
    const button = app!.container.querySelector("[data-user-id='8']")!;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(card_name()).toBeUndefined();
    click();
    expect(card_name()).toBe("King Hamlet");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    click();
    expect(card_name()).toBeUndefined();
});

it("goes on from a bot's card to its owner's", () => {
    const state = make_app_state();
    state.users[8] = {...state.users[8]!, is_bot: true, bot_type: 1, bot_owner_id: 11};
    const {click, card_name} = render_trigger(state);
    click();
    app!.container.querySelector<HTMLElement>(".user-card-user-chip")!.click();
    flush();
    expect(card_name()).toBe(state.users[11]!.full_name);
});
