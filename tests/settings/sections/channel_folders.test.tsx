import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ChannelFoldersSection} from "../../../src/settings/sections/channel_folders.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {
    json_response,
    request_url,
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
    for (let step = 0; step < 4; step += 1) {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
    }
}

function folder(
    id: number,
    name: string,
    order: number,
    is_archived = false,
): Record<string, unknown> {
    return {
        id,
        name,
        description: `About ${name}`,
        rendered_description: `<p>About <em>${name}</em></p>`,
        order,
        is_archived,
        creator_id: 11,
        date_created: 1,
    };
}

function channel(
    stream_id: number,
    name: string,
    folder_id: number | null,
    invite_only = false,
): Record<string, unknown> {
    return {stream_id, name, invite_only, is_web_public: false, folder_id};
}

function folder_state(role = 200): ReturnType<typeof make_app_state> {
    return make_app_state({
        users: {11: make_user({user_id: 11, role})},
        settings_data: {
            channel_folders: [
                folder(1, "Engineering", 1),
                folder(2, "Information", 0),
                folder(3, "Zoo", 2, true),
                folder(4, "Attic", 3, true),
            ],
            streams: [
                channel(10, "devel", 1),
                channel(11, "errors", 1, true),
                channel(12, "announce", 2),
                channel(13, "social", null),
            ],
            max_channel_folder_name_length: 60,
        },
    });
}

function folder_names(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".channel-folder-name")].map(
        (name) => name.textContent ?? "",
    );
}

function params_of(init: RequestInit | undefined): URLSearchParams {
    const body = init?.body;
    return body instanceof URLSearchParams ? body : new URLSearchParams();
}

function button_with_text(container: ParentNode, text: string): HTMLButtonElement {
    return [...container.querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => button.textContent === text,
    )!;
}

function type_into(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

describe("ChannelFoldersSection", () => {
    it("lists the active folders in order, with rendered descriptions", () => {
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        const {container} = rendered;
        expect(folder_names(container)).toEqual(["Information", "Engineering"]);
        expect(container.querySelector(":scope .channel-folder-description em")!.textContent).toBe(
            "Information",
        );
        rendered.update((draft) => {
            draft.settings_data["channel_folders"] = [];
        });
        expect(container.textContent).toContain("No channel folders configured.");
    });

    it("says so on a server without channel folders", () => {
        const state = folder_state();
        state.settings_data = {};
        rendered = render_with_app(() => <ChannelFoldersSection />, {state});
        expect(rendered.container.textContent).toContain(
            "This server does not support channel folders.",
        );
    });

    it("lets members only view a folder's details", () => {
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state(400)});
        const {container} = rendered;
        expect(container.querySelector(".settings-banner")?.textContent).toBe(
            "Only organization administrators can edit these settings.",
        );
        expect(container.textContent).not.toContain("Add a new channel folder");
        expect(container.querySelector(".row-move-handle")).toBeNull();
        container.querySelector<HTMLButtonElement>("[aria-label='View details']")!.click();
        flush();
        const dialog = container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Channel folder details");
        expect(dialog.querySelector<HTMLInputElement>("input")!.disabled).toBe(true);
        expect(dialog.querySelector("button[type=submit]")).toBeNull();
        expect(dialog.textContent).toContain("announce");
        expect(
            dialog.querySelector(":scope .channel-folder-channel .settings-icon-button"),
        ).toBeNull();
    });

    it("creates a folder", async () => {
        const routes = stub_fetch_routes({
            "/json/channel_folders/create": () => success_response({channel_folder_id: 5}),
        });
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        button_with_text(rendered.container, "Add a new channel folder").click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Create channel folder");
        const name = dialog.querySelector<HTMLInputElement>("input")!;
        expect(name.maxLength).toBe(60);
        type_into(name, " Design ");
        type_into(dialog.querySelector("textarea")!, "Mockups");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        const params = params_of(routes.mock.calls[0]?.[1]);
        expect(params.get("name")).toBe("Design");
        expect(params.get("description")).toBe("Mockups");
        expect(rendered.container.querySelector("dialog")).toBeNull();
    });

    it("edits a folder and moves channels in and out of it", async () => {
        let fail_add = true;
        const routes = stub_fetch_routes({
            "/json/channel_folders/1": () => success_response({}),
            "/json/streams/10": () => success_response({}),
            "/json/streams/13": () =>
                fail_add
                    ? json_response(400, {result: "error", msg: "Nope", code: "BAD_REQUEST"})
                    : success_response({}),
        });
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        rendered.container
            .querySelector<HTMLButtonElement>(
                ":scope tr[data-channel-folder-id='1'] .org-list-edit-button",
            )!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Manage channel folder");
        const submit = dialog.querySelector<HTMLButtonElement>("button[type=submit]")!;
        expect(submit.disabled).toBe(true);
        const channel_names = (): string[] =>
            [...dialog.querySelectorAll(".channel-folder-channel-name")].map(
                (name) => name.textContent ?? "",
            );
        expect(channel_names()).toEqual(["devel", "errors"]);
        type_into(dialog.querySelector<HTMLInputElement>(".settings-filter-input")!, "err");
        expect(channel_names()).toEqual(["errors"]);
        type_into(dialog.querySelector<HTMLInputElement>(".settings-filter-input")!, "zzz");
        expect(dialog.textContent).toContain("No matching channels.");
        type_into(dialog.querySelector<HTMLInputElement>(".settings-filter-input")!, "");

        // Remove devel, which the server's event then confirms.
        dialog
            .querySelector<HTMLButtonElement>(":scope [data-stream-id='10'] .settings-icon-button")!
            .click();
        await settle();
        expect(params_of(routes.mock.calls[0]?.[1]).get("folder_id")).toBe("null");
        expect(dialog.textContent).toContain("Channel removed!");
        rendered.update((draft) => {
            const streams = draft.settings_data["streams"];
            if (Array.isArray(streams)) {
                streams[0] = channel(10, "devel", null);
            }
        });
        expect(channel_names()).toEqual(["errors"]);

        // Add social: the first try fails.
        const select = dialog.querySelector<HTMLSelectElement>(".channel-folder-add-select")!;
        expect([...select.options].map((option) => option.textContent)).toEqual([
            "Select a channel",
            "announce",
            "devel",
            "social",
        ]);
        const add = button_with_text(dialog, "Add");
        expect(add.disabled).toBe(true);
        select.value = "13";
        select.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        add.click();
        await settle();
        expect(dialog.textContent).toContain("Failed adding channel to the folder: Nope");
        fail_add = false;
        add.click();
        await settle();
        expect(params_of(routes.mock.calls.at(-1)?.[1]).get("folder_id")).toBe("1");
        expect(dialog.textContent).toContain("Channel added!");
        expect(select.value).toBe("");

        type_into(dialog.querySelector<HTMLInputElement>("input")!, "Eng");
        expect(submit.disabled).toBe(false);
        submit.click();
        await settle();
        const update = routes.mock.calls.find(([url]) =>
            request_url(url).endsWith("/channel_folders/1"),
        );
        expect(params_of(update?.[1]).get("name")).toBe("Eng");
        expect(params_of(update?.[1]).get("description")).toBe("About Engineering");
    });

    it("moves a folder's channels out, then archives it", async () => {
        const routes = stub_fetch_routes({
            "/json/streams/10": () => success_response({}),
            "/json/streams/11": () => success_response({}),
            "/json/channel_folders/1": () => success_response({}),
        });
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        rendered.container
            .querySelector<HTMLButtonElement>(
                ":scope tr[data-channel-folder-id='1'] .settings-icon-button-danger",
            )!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Channels in this folder will become uncategorized.");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        const urls = routes.mock.calls.map(([url]) => request_url(url));
        expect(urls).toEqual(["/json/streams/10", "/json/streams/11", "/json/channel_folders/1"]);
        expect(params_of(routes.mock.calls[2]?.[1]).get("is_archived")).toBe("true");
    });

    it("stops archiving if a channel cannot leave the folder", async () => {
        const routes = stub_fetch_routes({
            "/json/streams/10": () =>
                json_response(400, {result: "error", msg: "Nope", code: "BAD_REQUEST"}),
            "/json/streams/11": () => success_response({}),
        });
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        rendered.container
            .querySelector<HTMLButtonElement>(
                ":scope tr[data-channel-folder-id='1'] .settings-icon-button-danger",
            )!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe(
            "Failed removing one or more channels from the folder: Nope",
        );
        expect(
            routes.mock.calls.some(([url]) => request_url(url).includes("channel_folders")),
        ).toBe(false);
    });

    it("reorders folders, archived ones last by name", async () => {
        const routes = stub_fetch_routes({
            "/json/channel_folders": () => success_response({}),
        });
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        rendered.container
            .querySelector<HTMLButtonElement>(".row-move-handle")!
            .dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
        await settle();
        expect(JSON.parse(params_of(routes.mock.calls[0]?.[1]).get("order")!)).toEqual([
            1, 2, 4, 3,
        ]);
    });

    it("does not reorder on a server from before folder order", () => {
        const state = folder_state();
        state.realm.zulip_feature_level = 400;
        rendered = render_with_app(() => <ChannelFoldersSection />, {state});
        expect(rendered.container.querySelector(".row-move-handle")).toBeNull();
    });
});
