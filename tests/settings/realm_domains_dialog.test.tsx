import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {RealmDomainsDialog} from "../../src/settings/sections/realm_domains_dialog.tsx";
import {json_response, stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import {
    DESDEMONA,
    button,
    dev_state,
    request_params,
    settle,
    type_into,
} from "../fixtures/realm_sections.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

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
    vi.useRealTimers();
});

function render(): RenderedApp {
    rendered = render_with_app(() => <RealmDomainsDialog on_close={() => undefined} />, {
        state: dev_state(DESDEMONA, {
            realm_domains: [{domain: "zulip.com", allow_subdomains: false}],
        }),
    });
    return rendered;
}

function status(container: HTMLElement): string {
    return container.querySelector(".realm-domains-status")?.textContent ?? "";
}

describe("RealmDomainsDialog", () => {
    it("adds a domain, and follows the realm_domains events", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm/domains": () => success_response({new_domain: [3, "acme.com"]}),
        });
        const app = render();
        const input = app.container.querySelector<HTMLInputElement>(".realm-domains-new-domain")!;
        type_into(input, " acme.com ");
        app.container
            .querySelector<HTMLInputElement>(":scope .realm-domains-add-row input[type=checkbox]")!
            .click();
        flush();
        input.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
        await settle();
        expect(request_params(fetch_mock)).toEqual({domain: "acme.com", allow_subdomains: "true"});
        expect(status(app.container)).toBe("Added successfully!");
        expect(input.value).toBe("");
        app.update((draft) => {
            draft.settings_data["realm_domains"] = [
                {domain: "zulip.com", allow_subdomains: false},
                {domain: "acme.com", allow_subdomains: true},
            ];
        });
        expect(
            [...app.container.querySelectorAll(".realm-domain-name")].map(
                (cell) => cell.textContent,
            ),
        ).toEqual(["zulip.com", "acme.com"]);
    });

    it("changes subdomains and removes domains", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm/domains/zulip.com": () => success_response({}),
        });
        const {container} = render();
        container
            .querySelector<HTMLInputElement>("[aria-label='Allow subdomains of zulip.com']")!
            .click();
        await settle();
        expect(fetch_mock.mock.calls[0]![1]!.method).toBe("PATCH");
        expect(request_params(fetch_mock)).toEqual({allow_subdomains: "true"});
        expect(status(container)).toBe("Update successful: Subdomains allowed for zulip.com");
        container
            .querySelector<HTMLInputElement>("[aria-label='Allow subdomains of zulip.com']")!
            .click();
        await settle();
        expect(status(container)).toBe(
            "Update successful: Subdomains no longer allowed for zulip.com",
        );
        button(container, "Remove").click();
        await settle();
        expect(fetch_mock.mock.calls[2]![1]!.method).toBe("DELETE");
        expect(status(container)).toBe("Deleted successfully!");
    });

    it("shows the server's error", async () => {
        stub_fetch_routes({
            "/json/realm/domains": () =>
                json_response(400, {result: "error", msg: "Invalid domain", code: "BAD_REQUEST"}),
        });
        const {container} = render();
        vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
        button(container, "Add").click();
        await vi.advanceTimersByTimeAsync(0);
        flush();
        expect(status(container)).toBe("Invalid domain");
        vi.advanceTimersByTime(3500);
        flush();
        expect(status(container)).toBe("");
    });
});
