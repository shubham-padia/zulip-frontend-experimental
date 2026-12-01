import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {DefaultChannelsSettings} from "../../src/settings/sections/default_channels.tsx";
import {make_app_state, make_user} from "../fixtures/app_state.ts";
import {
    json_response,
    request_url,
    stub_fetch_routes,
    success_response,
} from "../fixtures/fetch.ts";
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
});

async function settle(): Promise<void> {
    for (let step = 0; step < 3; step += 1) {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
    }
}

function channel(
    stream_id: number,
    name: string,
    fields: Record<string, unknown> = {},
): Record<string, unknown> {
    return {stream_id, name, invite_only: false, is_web_public: false, ...fields};
}

function default_channel_state(role = 200): ReturnType<typeof make_app_state> {
    return make_app_state({
        users: {11: make_user({user_id: 11, role})},
        settings_data: {
            realm_default_streams: [1, 3],
            streams: [
                channel(1, "Verona"),
                channel(2, "core team", {invite_only: true}),
                channel(3, "design", {is_web_public: true}),
                channel(4, "sandbox"),
                channel(5, "old", {is_archived: true}),
                channel(6, "Rome"),
            ],
        },
    });
}

function names(container: ParentNode): string[] {
    return [...container.querySelectorAll(".org-list-channel-name")].map(
        (name) => name.textContent ?? "",
    );
}

function params_of(init: RequestInit | undefined): URLSearchParams {
    const body = init?.body;
    return body instanceof URLSearchParams ? body : new URLSearchParams();
}

function choose(select: HTMLSelectElement, value: string): void {
    select.value = value;
    select.dispatchEvent(new Event("change", {bubbles: true}));
    flush();
}

describe("DefaultChannelsSettings", () => {
    it("lists the default channels by name, live from default_streams events", () => {
        rendered = render_with_app(() => <DefaultChannelsSettings />, {
            state: default_channel_state(),
        });
        const {container} = rendered;
        expect(names(container)).toEqual(["design", "Verona"]);
        expect(container.querySelector(".zulip-icon-globe")).not.toBeNull();
        container.querySelector<HTMLButtonElement>(".settings-table-sort-button")!.click();
        flush();
        expect(names(container)).toEqual(["Verona", "design"]);

        const filter = container.querySelector<HTMLInputElement>(".settings-filter-input")!;
        filter.value = "ver";
        filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        expect(names(container)).toEqual(["Verona"]);
        filter.value = "x";
        filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        expect(container.textContent).toContain("No default channels match your current filter.");
        rendered.update((draft) => {
            draft.settings_data["realm_default_streams"] = [];
        });
        expect(container.textContent).toContain("There are no default channels.");
    });

    it("is read-only for members", () => {
        rendered = render_with_app(() => <DefaultChannelsSettings />, {
            state: default_channel_state(400),
        });
        expect(rendered.container.textContent).not.toContain("Add channel");
        expect(rendered.container.querySelector(".settings-icon-button")).toBeNull();
    });

    it("removes a default channel, and shows the server's error", async () => {
        let fail = true;
        const routes = stub_fetch_routes({
            "/api/v1/default_streams": () =>
                fail
                    ? json_response(400, {result: "error", msg: "Nope", code: "BAD_REQUEST"})
                    : success_response({}),
        });
        rendered = render_with_app(() => <DefaultChannelsSettings />, {
            state: default_channel_state(),
        });
        const remove = rendered.container.querySelector<HTMLButtonElement>(
            ":scope [data-stream-id='1'] .default-channel-remove-button",
        )!;
        remove.click();
        await settle();
        expect(rendered.container.querySelector("[role=alert]")!.textContent).toBe("Nope");
        fail = false;
        remove.click();
        await settle();
        expect(rendered.container.querySelector("[role=alert]")).toBeNull();
        const [url, init] = routes.mock.calls[1]!;
        expect(request_url(url)).toBe("/api/v1/default_streams?stream_id=1");
        expect(init?.method).toBe("DELETE");
    });

    it("adds public, active channels that are not default yet", async () => {
        const routes = stub_fetch_routes({
            "/api/v1/default_streams": () => success_response({}),
        });
        rendered = render_with_app(() => <DefaultChannelsSettings />, {
            state: default_channel_state(),
        });
        [...rendered.container.querySelectorAll<HTMLButtonElement>("button")]
            .find((button) => button.textContent === "Add channel")!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        const submit = dialog.querySelector<HTMLButtonElement>("button[type=submit]")!;
        expect(submit.disabled).toBe(true);
        const selects = (): HTMLSelectElement[] => [
            ...dialog.querySelectorAll<HTMLSelectElement>(".default-channel-choice-select"),
        ];
        expect([...selects()[0]!.options].map((option) => option.textContent)).toEqual([
            "Select channel",
            "Rome",
            "sandbox",
        ]);
        choose(selects()[0]!, "6");
        expect(selects()).toHaveLength(2);
        // A chosen channel is not offered again.
        expect([...selects()[1]!.options].map((option) => option.textContent)).toEqual([
            "Select channel",
            "sandbox",
        ]);
        choose(selects()[1]!, "4");
        choose(selects()[0]!, "");
        expect(selects().map((select) => select.value)).toEqual(["4", ""]);
        choose(selects()[1]!, "6");
        dialog.querySelector<HTMLButtonElement>(":scope .default-channel-choice button")!.click();
        flush();
        expect(selects().map((select) => select.value)).toEqual(["6", ""]);
        choose(selects()[1]!, "4");
        submit.click();
        await settle();
        expect(routes.mock.calls.map(([, init]) => params_of(init).get("stream_id"))).toEqual([
            "6",
            "4",
        ]);
        expect(rendered.container.querySelector("dialog")).toBeNull();
    });

    it("keeps the dialog open if a channel could not be added", async () => {
        stub_fetch_routes({
            "/api/v1/default_streams": () =>
                json_response(400, {result: "error", msg: "Nope", code: "BAD_REQUEST"}),
        });
        rendered = render_with_app(() => <DefaultChannelsSettings />, {
            state: default_channel_state(),
        });
        [...rendered.container.querySelectorAll<HTMLButtonElement>("button")]
            .find((button) => button.textContent === "Add channel")!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        choose(dialog.querySelector<HTMLSelectElement>(".default-channel-choice-select")!, "6");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe(
            "Failed adding one or more channels: Nope",
        );
    });
});
