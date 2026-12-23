import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {DataExportsSection} from "../../../src/settings/sections/data_exports.tsx";
import type {AppState} from "../../../src/state/types.ts";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {
    json_response,
    request_params,
    stub_fetch_routes,
    success_response,
} from "../../fixtures/fetch.ts";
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

const exports = [
    {
        id: 1,
        acting_user_id: 11,
        export_time: 1_700_000_000,
        export_url: "http://localhost:9991/export.tar.gz",
        deleted_timestamp: null,
        failed_timestamp: null,
        pending: false,
        export_type: "full_with_consent",
    },
    {
        id: 2,
        acting_user_id: 8,
        export_time: 1_700_000_000,
        export_url: null,
        deleted_timestamp: 1_700_100_000,
        failed_timestamp: null,
        pending: false,
        export_type: "public",
    },
];

const consents = [
    {user_id: 8, consented: true, email_address_visibility: 1},
    {user_id: 11, consented: false, email_address_visibility: 5},
];

function exports_state(): AppState {
    return make_app_state({
        current_user_id: 11,
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago", role: 200}),
        },
        settings_data: {user_settings: {allow_private_data_export: false}},
    });
}

describe("DataExportsSection", () => {
    it("lists exports and their status, live from events", async () => {
        stub_fetch_routes({
            "/json/export/realm": () => success_response({exports}),
            "/json/export/realm/consents": () => success_response({export_consents: consents}),
        });
        rendered = render_with_app(() => <DataExportsSection />, {state: exports_state()});
        await settle();
        const text = rendered.container.textContent;
        expect(text).toContain("Public and private data (with consent)");
        expect(text).toContain("Complete");
        expect(text).toContain("Deleted:");
        expect(rendered.container.querySelectorAll("[aria-label=Delete]")).toHaveLength(1);

        rendered.update((draft) => {
            draft.settings_data["realm_exports"] = [
                {...exports[0], id: 3, export_url: null, pending: true},
            ];
        });
        expect(rendered.container.querySelectorAll(":scope tbody tr")).toHaveLength(1);
        expect(rendered.container.querySelector("[role=status]")).not.toBeNull();
    });

    it("says that exports are loading, or why they did not load", async () => {
        const answer = Promise.withResolvers<Response>();
        stub_fetch_routes({
            "/json/export/realm": async () => await answer.promise,
            "/json/export/realm/consents": () => success_response({export_consents: consents}),
        });
        rendered = render_with_app(() => <DataExportsSection />, {state: exports_state()});
        await settle();
        const {container} = rendered;
        expect(container.querySelector(".settings-empty-state")!.textContent).toBe("Loading…");
        answer.resolve(json_response(500, {}));
        await settle();
        expect(container.textContent).toContain("An unknown error occurred.");
        expect(container.querySelector("table")).toBeNull();
    });

    it("starts an export with the chosen type", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/export/realm": (init) =>
                init.method === "POST"
                    ? success_response({id: 5})
                    : success_response({exports: []}),
            "/json/export/realm/consents": () => success_response({export_consents: consents}),
        });
        rendered = render_with_app(() => <DataExportsSection />, {state: exports_state()});
        await settle();
        expect(rendered.container.textContent).toContain("There are no exports.");
        [...rendered.container.querySelectorAll("button")]
            .find((button) => button.textContent === "Start export")!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Exporting private data for 1 user (2 users total).");
        expect(dialog.textContent).toContain("allow your private data to be exported");
        expect(dialog.textContent).toContain("of 1 user.");
        expect(dialog.textContent).toContain("will be unable to log in");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        const post = fetch_mock.mock.calls.find(([, init]) => init?.method === "POST")!;
        expect(request_params(post[1])["export_type"]).toBe("full_with_consent");
        expect(rendered.container.textContent).toContain(
            "Export started. Check back in a few minutes.",
        );
    });

    it("filters export permissions", async () => {
        stub_fetch_routes({
            "/json/export/realm": () => success_response({exports: []}),
            "/json/export/realm/consents": () => success_response({export_consents: consents}),
        });
        rendered = render_with_app(() => <DataExportsSection />, {state: exports_state()});
        await settle();
        [...rendered.container.querySelectorAll<HTMLButtonElement>("[role=tab]")][1]!.click();
        flush();
        const names = (): string[] =>
            [...rendered!.container.querySelectorAll(":scope tbody .settings-user-pill-name")].map(
                (element) => element.textContent,
            );
        expect(names()).toEqual(["King Hamlet"]);
        const filter = rendered.container.querySelector<HTMLSelectElement>(
            "select[aria-label='Filter by export permission']",
        )!;
        filter.value = "not-granted";
        filter.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        expect(names()).toEqual(["Iago"]);

        rendered.update((draft) => {
            draft.settings_data["export_consent_changes"] = {"11": true};
        });
        expect(names()).toEqual([]);
    });
});
