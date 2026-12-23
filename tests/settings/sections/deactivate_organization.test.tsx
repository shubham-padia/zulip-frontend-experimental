import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {DeactivateOrganization} from "../../../src/settings/sections/deactivate_organization.tsx";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import {
    DESDEMONA,
    IAGO,
    button,
    change_select,
    dev_state,
    request_params,
    settle,
    type_into,
} from "../../fixtures/realm_sections.ts";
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

function render(user_id: number, fields: Record<string, unknown> = {}): RenderedApp {
    rendered = render_with_app(() => <DeactivateOrganization />, {
        state: dev_state(user_id, fields),
    });
    return rendered;
}

function open_dialog(container: HTMLElement): HTMLDialogElement {
    button(container, "Deactivate organization").click();
    flush();
    return container.querySelector("dialog")!;
}

function delay_select(dialog: HTMLElement): HTMLSelectElement {
    return dialog.querySelector<HTMLSelectElement>("select")!;
}

function submit_button(dialog: HTMLElement): HTMLButtonElement {
    return dialog.querySelector<HTMLButtonElement>("button[type=submit]")!;
}

function description(dialog: HTMLElement): string {
    return dialog.querySelector(".realm-deletion-description")!.textContent;
}

describe("DeactivateOrganization", () => {
    it("is only for owners", () => {
        const {container} = render(IAGO);
        expect(container.textContent).toBe("");
    });

    it("deactivates after the chosen delay, and waits for the event", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm/deactivate": () => success_response({}),
        });
        const {container, actions} = render(DESDEMONA);
        const dialog = open_dialog(container);
        expect(dialog.textContent).toContain("All users will lose access");
        // The dev server keeps data for at least 14 days.
        expect([...delay_select(dialog).options].map((option) => option.text)).toEqual([
            "14 days",
            "30 days",
            "90 days",
            "1 year",
            "2 years",
            "Never",
            "Custom",
        ]);
        expect(delay_select(dialog).value).toBe(String(14 * 24 * 60));
        expect(description(dialog)).toMatch(/^Data will be deleted after /);
        change_select(delay_select(dialog), String(30 * 24 * 60));
        submit_button(dialog).click();
        await settle();
        expect(fetch_mock.mock.calls[0]![0]).toBe("/json/realm/deactivate");
        expect(request_params(fetch_mock)).toEqual({deletion_delay_days: "30"});
        // The session ends on the server's event, not here.
        expect(actions.calls).toEqual([]);
        expect(dialog.isConnected).toBe(true);
        expect(submit_button(dialog).disabled).toBe(true);
    });

    it("can keep the data", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm/deactivate": () => success_response({}),
        });
        const {container} = render(DESDEMONA);
        const dialog = open_dialog(container);
        change_select(delay_select(dialog), "never");
        expect(description(dialog)).toBe("Data will not be automatically deleted");
        submit_button(dialog).click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({deletion_delay_days: "null"});
    });

    it("validates a custom time", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm/deactivate": () => success_response({}),
        });
        const {container} = render(DESDEMONA);
        const dialog = open_dialog(container);
        change_select(delay_select(dialog), "custom");
        expect(dialog.textContent).toContain("Custom time (14+ days)");
        const input = dialog.querySelector<HTMLInputElement>(".realm-time-limit-custom-input")!;
        expect(input.value).toBe("14");
        type_into(input, "3");
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(submit_button(dialog).disabled).toBe(true);
        expect(description(dialog)).toBe("");
        change_select(dialog.querySelector(".realm-deletion-unit")!, "weeks");
        expect(input.getAttribute("aria-invalid")).toBe("false");
        expect(submit_button(dialog).disabled).toBe(false);
        submit_button(dialog).click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({deletion_delay_days: "21"});
    });

    it("deletes a demo organization at once without the owner's email", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm/deactivate": () => success_response({}),
        });
        const {container} = render(DESDEMONA, {
            demo_organization_scheduled_deletion_date: Date.now() / 1000 + 30 * 24 * 60 * 60,
            delivery_email: "",
        });
        const dialog = open_dialog(container);
        expect(dialog.querySelector("select")).toBeNull();
        expect(dialog.textContent).toContain("All data will be immediately deleted.");
        submit_button(dialog).click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({deletion_delay_days: "0"});
    });

    it("shows the server's error", async () => {
        stub_fetch_routes({
            "/json/realm/deactivate": () =>
                json_response(400, {result: "error", msg: "Invalid deletion_delay_days"}),
        });
        const {container, actions} = render(DESDEMONA);
        const dialog = open_dialog(container);
        submit_button(dialog).click();
        await settle();
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe(
            "Invalid deletion_delay_days",
        );
        expect(actions.calls).toEqual([]);
    });
});
