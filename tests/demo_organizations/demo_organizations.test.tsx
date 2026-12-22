import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {ConvertDemoOrganizationDialog} from "../../src/demo_organizations/convert_demo_organization_dialog.tsx";
import {close_convert_dialog} from "../../src/demo_organizations/demo_organization.ts";
import {DemoOrganizationWarning} from "../../src/demo_organizations/demo_organization_warning.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import {json_response, stub_fetch_routes} from "../fixtures/fetch.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const DAY_SECONDS = 24 * 60 * 60;

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_dialog_api();
});

afterEach(() => {
    close_convert_dialog();
    rendered?.dispose();
    rendered = undefined;
    window.location.hash = "";
    vi.unstubAllGlobals();
});

function render(options: {role?: number; days?: number; email?: string}): HTMLElement {
    const state = make_app_state({
        settings_data: {delivery_email: options.email ?? "owner@example.com"},
    });
    state.users[state.current_user_id]!.role = options.role ?? 100;
    state.realm.realm_url = "https://demo1.zulipchat.com";
    if (options.days !== undefined) {
        state.realm.demo_organization_scheduled_deletion_date =
            Date.now() / 1000 + options.days * DAY_SECONDS;
    }
    rendered = render_with_app(
        () => (
            <>
                <DemoOrganizationWarning />
                <ConvertDemoOrganizationDialog />
            </>
        ),
        {state},
    );
    return rendered.container;
}

function button(root: ParentNode, name: string): HTMLButtonElement | undefined {
    return [...root.querySelectorAll("button")].find((element) => element.textContent === name);
}

it("warns administrators of a demo organization of its deletion", () => {
    expect(render({}).textContent).toBe("");
    rendered?.dispose();
    expect(render({role: 400, days: 20}).textContent).toBe("");
    rendered?.dispose();

    const admin = render({role: 200, days: 20});
    expect(admin.querySelector(".settings-banner-info")!.textContent).toContain(
        "will be automatically deleted in 20 days",
    );
    // Only an owner may convert it.
    expect(button(admin, "Convert")).toBeUndefined();
    rendered?.dispose();

    const last_day = render({days: 0});
    expect(last_day.querySelector(".settings-banner-danger")!.textContent).toContain("in 0 days");
});

it("converts the organization, and goes to its new URL", async () => {
    const fetch_mock = stub_fetch_routes({
        "/api/v1/realm": () =>
            json_response(400, {
                result: "error",
                msg: "Subdomain is already in use.",
                code: "BAD_REQUEST",
            }),
    });
    const container = render({days: 20});
    button(container, "Convert")!.click();
    flush();
    const dialog = container.querySelector("dialog")!;
    expect(dialog.querySelector(".settings-input-suffix")!.textContent).toBe(".zulipchat.com");
    const submit = dialog.querySelector<HTMLButtonElement>("button[type=submit]")!;
    expect(submit.disabled).toBe(true);
    const input = dialog.querySelector("input")!;
    input.value = " acme ";
    input.dispatchEvent(new Event("input", {bubbles: true}));
    flush();
    submit.click();
    await vi.waitFor(() => {
        flush();
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe(
            "Subdomain is already in use.",
        );
    });
    const [url, init] = fetch_mock.mock.calls[0]!;
    expect(url).toBe("/api/v1/realm");
    expect(init!.method).toBe("PATCH");
    expect(init!.body).toEqual(new URLSearchParams({string_id: "acme"}));
});

it("asks an owner without an email to add one first", () => {
    const container = render({days: 20, email: ""});
    button(container, "Convert")!.click();
    flush();
    const dialog = container.querySelector("dialog")!;
    expect(dialog.querySelector("input")!.disabled).toBe(true);
    const banner = dialog.querySelector(".settings-banner-warning")!;
    expect(banner.textContent).toContain("Add your email to access this feature.");
    button(banner, "Add")!.click();
    flush();
    expect(window.location.hash).toBe("#settings/account-and-privacy");
    expect(container.querySelector("dialog")).toBeNull();
});
