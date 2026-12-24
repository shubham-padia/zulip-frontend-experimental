import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it} from "vitest";

import {PopoverLayer} from "../../../src/popovers/popover_layer.tsx";
import {SettingsUserPill} from "../../../src/settings/controls/settings_user_pill.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {stub_popover_api} from "../../fixtures/popover.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";

let app: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    app?.dispose();
    app = undefined;
});

it("opens the user's card, and marks bots and deactivated users", () => {
    app = render_with_app(
        () => (
            <>
                <SettingsUserPill user_id={8} />
                <PopoverLayer />
            </>
        ),
        {state: make_app_state()},
    );
    const {container} = app;
    expect(container.querySelector(".person-label")).toBeNull();
    expect(container.querySelector(".settings-user-pill-deactivated")).toBeNull();
    container.querySelector<HTMLElement>("button")!.click();
    flush();
    expect(container.querySelector(".user-card-name")!.textContent).toBe("King Hamlet");

    app.update((draft) => {
        draft.users[8]!.is_bot = true;
        draft.users[8]!.is_active = false;
    });
    expect(container.querySelector(".person-label")!.textContent).toBe("Bot");
    expect(container.querySelector(".deactivated-person-name")!.textContent).toBe("King Hamlet");
    expect(container.querySelector(".settings-user-pill-deactivated")).not.toBeNull();
});
