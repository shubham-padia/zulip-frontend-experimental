import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {
    asked_to_log_in,
    close_login_prompt,
    login_prompt,
    open_login_prompt,
} from "../../src/login/login_prompt.ts";
import {LoginPromptDialog} from "../../src/login/login_prompt_dialog.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let app: RenderedApp;

beforeEach(() => {
    stub_dialog_api();
    window.location.hash = "";
    app = render_with_app(() => <LoginPromptDialog />, {
        state: make_app_state({is_spectator: true}),
    });
});

afterEach(() => {
    close_login_prompt();
    flush();
    app.dispose();
    window.location.hash = "";
});

function dialog(): HTMLElement | null {
    return app.container.querySelector("dialog");
}

function click(label: string): void {
    const button = [...app.container.querySelectorAll("button")].find(
        (candidate) => (candidate.ariaLabel ?? candidate.textContent) === label,
    );
    button!.click();
    flush();
}

it("opens for spectators only", () => {
    expect(asked_to_log_in({is_spectator: false})).toBe(false);
    flush();
    expect(dialog()).toBeNull();

    expect(asked_to_log_in({is_spectator: true})).toBe(true);
    flush();
    expect(dialog()!.textContent).toContain("Join Zulip Dev");
    const sign_up = dialog()!.querySelector<HTMLAnchorElement>("a.action-button")!;
    expect(sign_up.textContent).toBe("Sign up");
    expect(new URL(sign_up.href).pathname).toBe("/register/");

    click("Close");
    expect(login_prompt()).toBeUndefined();
    expect(dialog()).toBeNull();
    expect(app.actions.calls).toEqual([]);
});

it("logs in to where the user wanted to go", async () => {
    open_login_prompt({hash: "#narrow/dm/8-King-Hamlet", is_private_conversation: true});
    flush();
    expect(dialog()!.textContent).toContain("This is not a publicly accessible conversation.");
    expect(window.location.hash).toBe("");
    click("Log in");
    await vi.waitFor(() => {
        expect(app.actions.calls).toContainEqual(["log_in"]);
    });
    expect(window.location.hash).toBe("#narrow/dm/8-King-Hamlet");
});

it("stays where the user is without a requested view", async () => {
    window.location.hash = "#feed";
    open_login_prompt();
    flush();
    expect(dialog()!.textContent).not.toContain("publicly accessible");
    click("Log in");
    await vi.waitFor(() => {
        expect(app.actions.calls).toContainEqual(["log_in"]);
    });
    expect(window.location.hash).toBe("#feed");
});
