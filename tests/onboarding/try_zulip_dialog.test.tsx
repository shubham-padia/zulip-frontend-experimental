import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it} from "vitest";

import {TryZulipDialog} from "../../src/onboarding/try_zulip_dialog.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_dialog_api();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    window.history.replaceState(null, "", "/");
});

function dialog(options: {realm_url?: string; is_spectator?: boolean}): HTMLElement | null {
    const state = make_app_state();
    state.is_spectator = options.is_spectator ?? true;
    state.realm.realm_url = options.realm_url ?? "https://chat.zulip.org";
    rendered = render_with_app(() => <TryZulipDialog />, {state});
    return rendered.container.querySelector("dialog");
}

it("welcomes visitors from Zulip's website once", () => {
    window.history.replaceState(null, "", "/?show_try_zulip_modal#recent");
    const element = dialog({})!;
    expect(element.textContent).toContain("Welcome to the Zulip development community!");
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("#recent");
    element.querySelector<HTMLButtonElement>(".dialog-submit")!.click();
    flush();
    expect(rendered!.container.querySelector("dialog")).toBeNull();
});

it.each([
    ["was not asked for", "/", {}],
    ["is for another organization", "/?show_try_zulip_modal", {realm_url: "https://a.example.com"}],
    ["is for a user", "/?show_try_zulip_modal", {is_spectator: false}],
])("stays closed when it %s", (_reason, url, options) => {
    window.history.replaceState(null, "", url);
    expect(dialog(options)).toBeNull();
});
