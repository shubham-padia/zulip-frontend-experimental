import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {DefaultChannelsSettings} from "../../../src/settings/sections/default_channels.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../../fixtures/example_channel.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {
    json_response,
    request_url,
    stub_fetch_routes,
    success_response,
} from "../../fixtures/fetch.ts";
import {stub_popover_api} from "../../fixtures/popover.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";
import {choose_sort, row_details, row_names} from "../../fixtures/rich_rows.ts";
import {
    choose_dropdown_option,
    close_dropdown,
    dropdown_option_names,
    open_dropdown,
} from "../../fixtures/settings_dropdown.ts";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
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

function default_channel_state(role = 200): ReturnType<typeof make_app_state> {
    const state = make_app_state({
        users: {11: make_user({user_id: 11, role})},
        channels: {
            1: make_channel({
                stream_id: 1,
                name: "Verona",
                rendered_description: "<p>A city in <strong>Italy</strong></p>",
            }),
            2: make_channel({stream_id: 2, name: "core team", invite_only: true}),
        },
        // Those the user is not subscribed to are listed too.
        unsubscribed_channels: {
            3: make_channel_info({stream_id: 3, name: "design", is_web_public: true}),
            4: make_channel_info({stream_id: 4, name: "sandbox"}),
            6: make_channel_info({stream_id: 6, name: "Rome"}),
        },
        archived_channels: {
            5: make_channel_info({stream_id: 5, name: "old", is_archived: true}),
        },
    });
    state.realm.realm_default_streams = [1, 3];
    return state;
}

function params_of(init: RequestInit | undefined): URLSearchParams {
    const body = init?.body;
    return body instanceof URLSearchParams ? body : new URLSearchParams();
}

describe("DefaultChannelsSettings", () => {
    it("lists the default channels by name, live from default_streams events", () => {
        rendered = render_with_app(() => <DefaultChannelsSettings />, {
            state: default_channel_state(),
        });
        const {container} = rendered;
        expect(row_names(container)).toEqual(["design", "Verona"]);
        expect(row_details(container)).toEqual(["A city in Italy"]);
        expect(container.querySelector(".zulip-icon-globe")).not.toBeNull();
        choose_sort(container, "Descending");
        expect(row_names(container)).toEqual(["Verona", "design"]);

        const filter = container.querySelector<HTMLInputElement>(".settings-filter-input")!;
        filter.value = "ver";
        filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        expect(row_names(container)).toEqual(["Verona"]);
        filter.value = "x";
        filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        expect(container.textContent).toContain("No default channels match your current filter.");
        rendered.update((draft) => {
            draft.realm.realm_default_streams = [];
        });
        expect(container.textContent).toContain("There are no default channels.");
    });

    it("is read-only for members", () => {
        rendered = render_with_app(() => <DefaultChannelsSettings />, {
            state: default_channel_state(400),
        });
        expect(rendered.container.querySelector(".settings-banner")?.textContent).toBe(
            "Only organization administrators can edit these settings.",
        );
        expect(rendered.container.textContent).not.toContain("Add channel");
        expect(rendered.container.querySelector(".settings-icon-button")).toBeNull();
    });

    it("removes a default channel, and shows the server's error", async () => {
        let fail = true;
        const routes = stub_fetch_routes({
            "/json/default_streams": () =>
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
        remove.focus();
        remove.click();
        flush();
        // Not disabled, which would take the focus from it.
        expect(remove.disabled).toBe(false);
        remove.click();
        await settle();
        expect(routes).toHaveBeenCalledTimes(1);
        expect(document.activeElement).toBe(remove);
        expect(rendered.container.querySelector("[role=alert]")!.textContent).toBe(
            "Could not remove Verona from the default channels: Nope",
        );
        fail = false;
        remove.click();
        await settle();
        expect(rendered.container.querySelector("[role=alert]")).toBeNull();
        const [url, init] = routes.mock.calls[1]!;
        expect(request_url(url)).toBe("/json/default_streams?stream_id=1");
        expect(init?.method).toBe("DELETE");
    });

    it("adds public, active channels that are not default yet", async () => {
        const routes = stub_fetch_routes({
            "/json/default_streams": () => success_response({}),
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
        const buttons = (): HTMLButtonElement[] => [
            ...dialog.querySelectorAll<HTMLButtonElement>(".settings-dropdown-button"),
        ];
        const texts = (): (string | null)[] => buttons().map((button) => button.textContent);
        const offered = (index: number): string[] => {
            const button = buttons()[index]!;
            open_dropdown(button);
            const names = dropdown_option_names(button);
            close_dropdown(button);
            return names;
        };
        expect(document.activeElement).toBe(buttons()[0]);
        expect(texts()).toEqual(["Select channel"]);
        expect(offered(0)).toEqual(["Rome", "sandbox"]);
        choose_dropdown_option(buttons()[0]!, "Rome");
        // A chosen channel is not offered again.
        expect(offered(1)).toEqual(["sandbox"]);
        choose_dropdown_option(buttons()[1]!, "sandbox");
        expect(texts()).toEqual(["Rome", "sandbox", "Select channel"]);
        dialog.querySelector<HTMLButtonElement>(".settings-icon-button")!.click();
        flush();
        expect(texts()).toEqual(["sandbox", "Select channel"]);
        choose_dropdown_option(buttons()[0]!, "Rome");
        choose_dropdown_option(buttons()[1]!, "sandbox");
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
            "/json/default_streams": () =>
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
        choose_dropdown_option(
            dialog.querySelector<HTMLButtonElement>(".settings-dropdown-button")!,
            "Rome",
        );
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe(
            "Failed adding one or more channels: Nope",
        );
    });
});
