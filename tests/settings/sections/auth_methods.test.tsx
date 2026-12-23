import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {AuthMethodsSection} from "../../../src/settings/sections/auth_methods.tsx";
import type {AppState} from "../../../src/state/types.ts";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {request_params, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        this.open = false;
    });
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.unstubAllGlobals();
});

async function settle(): Promise<void> {
    for (let i = 0; i < 3; i += 1) {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
    }
}

function checkbox(container: HTMLElement, label: string): HTMLInputElement {
    const element = [...container.querySelectorAll(".settings-checkbox")].find((candidate) =>
        candidate.textContent.trim().startsWith(label),
    )!;
    return element.querySelector("input")!;
}

function auth_state(role: number): AppState {
    return make_app_state({
        current_user_id: 11,
        users: {11: make_user({user_id: 11, role})},
        settings_data: {
            realm_authentication_methods: {
                Email: {enabled: true, available: true},
                GitHub: {enabled: false, available: true},
                SAML: {enabled: false, available: false, unavailable_reason: "Needs a plan."},
            },
        },
    });
}

describe("AuthMethodsSection", () => {
    it("lets owners change methods, keeping the last one", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        rendered = render_with_app(() => <AuthMethodsSection />, {state: auth_state(100)});
        const container = rendered.container;
        expect(container.textContent).not.toContain("Only organization owners");
        expect(checkbox(container, "Email").disabled).toBe(true);
        expect(checkbox(container, "SAML").disabled).toBe(true);
        expect(container.textContent).toContain("Needs a plan.");
        checkbox(container, "GitHub").click();
        flush();
        expect(checkbox(container, "Email").disabled).toBe(false);
        checkbox(container, "Email").click();
        flush();
        expect(checkbox(container, "GitHub").disabled).toBe(true);

        [...container.querySelectorAll("button")]
            .find((button) => button.textContent === "Save changes")!
            .click();
        await settle();
        const sent = request_params(fetch_mock.mock.calls[0]![1]);
        expect(JSON.parse(sent["authentication_methods"]!)).toEqual({
            Email: false,
            GitHub: true,
            SAML: false,
        });
    });

    it("discards changes", () => {
        rendered = render_with_app(() => <AuthMethodsSection />, {state: auth_state(100)});
        const container = rendered.container;
        checkbox(container, "GitHub").click();
        flush();
        [...container.querySelectorAll("button")]
            .find((button) => button.textContent === "Discard")!
            .click();
        flush();
        expect(checkbox(container, "GitHub").checked).toBe(false);
    });

    it("is read-only for administrators", () => {
        rendered = render_with_app(() => <AuthMethodsSection />, {state: auth_state(200)});
        expect(rendered.container.textContent).toContain(
            "Only organization owners can edit these settings.",
        );
        expect(checkbox(rendered.container, "GitHub").disabled).toBe(true);
    });
});
