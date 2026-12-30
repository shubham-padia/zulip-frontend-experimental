import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {close_popover, open_popover} from "../../../src/popovers/popover_state.ts";
import {ChannelFoldersSection} from "../../../src/settings/sections/channel_folders.tsx";
import type {ChannelFolder} from "../../../src/state/types.ts";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../../fixtures/example_channel.ts";
import {make_channel_folder} from "../../fixtures/example_channel_folder.ts";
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
    close_popover();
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

function folder(id: number, name: string, order: number, is_archived = false): ChannelFolder {
    return make_channel_folder({
        id,
        name,
        description: `About ${name}`,
        rendered_description: `<p>About <em>${name}</em></p>`,
        order,
        is_archived,
    });
}

function folder_state(role = 200): ReturnType<typeof make_app_state> {
    return make_app_state({
        users: {11: make_user({user_id: 11, role})},
        settings_data: {max_channel_folder_name_length: 60},
        channel_folders: {
            1: folder(1, "Engineering", 1),
            2: folder(2, "Information", 0),
            3: folder(3, "Zoo", 2, true),
            4: folder(4, "Attic", 3, true),
        },
        channels: {
            10: make_channel({stream_id: 10, name: "devel", folder_id: 1}),
            11: make_channel({stream_id: 11, name: "errors", folder_id: 1, invite_only: true}),
            13: make_channel({stream_id: 13, name: "social"}),
        },
        unsubscribed_channels: {
            12: make_channel_info({stream_id: 12, name: "announce", folder_id: 2}),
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

function choose_folder(container: HTMLElement, folder_id: number): void {
    container
        .querySelector<HTMLButtonElement>(
            `:scope [data-channel-folder-id='${CSS.escape(String(folder_id))}'] .channel-folder-button`,
        )!
        .click();
    flush();
}

function channel_names(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".folder-channel-name")].map(
        (name) => name.textContent ?? "",
    );
}

function drag(
    target: Element,
    type: "dragstart" | "dragover" | "dragleave" | "drop" | "dragend",
    point: {clientX?: number; clientY?: number} = {},
): Event {
    const event = Object.assign(new MouseEvent(type, {bubbles: true, cancelable: true, ...point}), {
        dataTransfer: null,
    });
    target.dispatchEvent(event);
    flush();
    return event;
}

describe("ChannelFoldersSection", () => {
    it("lists the active folders in order, beside what is in the first", () => {
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        const {container} = rendered;
        expect(folder_names(container)).toEqual(["Information", "Engineering"]);
        expect(
            [...container.querySelectorAll(".channel-folder-count")].map(
                (count) => count.textContent,
            ),
        ).toEqual(["1", "2"]);
        expect(channel_names(container)).toEqual(["announce"]);
        expect(container.textContent).toContain("In no folder: social");
        choose_folder(container, 1);
        expect(channel_names(container)).toEqual(["devel", "errors"]);
        expect(container.querySelector("[aria-current]")!.textContent).toContain("Engineering");
        // The first shows again when the chosen one goes.
        rendered.update((draft) => {
            draft.channel_folders[1]!.is_archived = true;
        });
        expect(channel_names(container)).toEqual(["announce"]);
    });

    it("keeps showing a folder that moves in the order, until it is deleted", () => {
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        const {container} = rendered;
        const description = container.querySelector<HTMLTextAreaElement>(
            ":scope .channel-folder-details textarea",
        )!;
        type_into(description, "Being written");
        description.focus();
        // Someone else moves the first folder, and nobody chose one here.
        rendered.update((draft) => {
            draft.channel_folders[1]!.order = 0;
            draft.channel_folders[2]!.order = 1;
        });
        expect(folder_names(container)).toEqual(["Engineering", "Information"]);
        expect(container.querySelector(".channel-folder-row-current")!.textContent).toContain(
            "Information",
        );
        expect(document.activeElement).toBe(description);
        expect(description.value).toBe("Being written");

        rendered.update((draft) => {
            draft.channel_folders[2]!.is_archived = true;
        });
        expect(container.querySelector(".channel-folder-row-current")!.textContent).toContain(
            "Engineering",
        );
    });

    it("opens a channel's card from its name", () => {
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        rendered.container.querySelector<HTMLButtonElement>(".folder-channel-name")!.click();
        flush();
        expect(open_popover()).toMatchObject({kind: "channel_card", channel_id: 12});
    });

    it("offers the first folder", () => {
        const state = folder_state();
        state.channel_folders = {};
        rendered = render_with_app(() => <ChannelFoldersSection />, {state});
        expect(rendered.container.textContent).toContain("No channel folders configured.");
        button_with_text(rendered.container, "Add a new channel folder").click();
        flush();
        expect(rendered.container.querySelector("dialog")!.textContent).toContain(
            "Create channel folder",
        );
    });

    it("says so on a server without channel folders", () => {
        const state = folder_state();
        state.realm.zulip_feature_level = 388;
        rendered = render_with_app(() => <ChannelFoldersSection />, {state});
        expect(rendered.container.textContent).toContain(
            "This server does not support channel folders.",
        );
    });

    it("lets members only look", () => {
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state(400)});
        const {container} = rendered;
        expect(container.querySelector(".settings-banner")?.textContent).toBe(
            "Only organization administrators can edit these settings.",
        );
        expect(container.querySelector(":scope .channel-folder-description em")!.textContent).toBe(
            "Information",
        );
        expect(channel_names(container)).toEqual(["announce"]);
        expect(
            container.querySelector("input, textarea, [draggable], .row-move-handle"),
        ).toBeNull();
        expect(container.querySelector(":scope .folder-channel .icon-button")).toBeNull();
        expect(container.textContent).not.toContain("Create new folder");
        expect(container.textContent).not.toContain("Delete folder");
    });

    it("creates a folder", async () => {
        const routes = stub_fetch_routes({
            "/json/channel_folders/create": () => success_response({channel_folder_id: 5}),
        });
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        button_with_text(rendered.container, "Create new folder").click();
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

        // It is the chosen one as soon as the server's event brings it,
        // and offers the channels that are in no folder.
        const added = routes.mock.calls.length;
        rendered.update((draft) => {
            draft.channel_folders[5] = folder(5, "Design", 5);
        });
        expect(rendered.container.querySelector("[aria-current]")!.textContent).toContain("Design");
        expect(rendered.container.textContent).toContain("Not in a folder yet");
        expect(rendered.container.textContent).not.toContain("In no folder");
        expect(channel_names(rendered.container)).toEqual(["social"]);
        expect(routes.mock.calls).toHaveLength(added);
    });

    it("saves a folder's name and description", async () => {
        const routes = stub_fetch_routes({
            "/json/channel_folders/2": () => success_response({}),
        });
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        const {container} = rendered;
        const name = container.querySelector<HTMLInputElement>(
            ":scope .channel-folder-details input",
        )!;
        expect(button_with_text(container, "Save changes")).toBeUndefined();
        type_into(name, " ");
        expect(button_with_text(container, "Save changes").disabled).toBe(true);
        type_into(name, " News ");
        type_into(container.querySelector(":scope .channel-folder-details textarea")!, "Headlines");
        button_with_text(container, "Save changes").click();
        await settle();
        const params = params_of(routes.mock.calls[0]?.[1]);
        expect(params.get("name")).toBe("News");
        expect(params.get("description")).toBe("Headlines");
    });

    it("moves channels in and out of a folder", async () => {
        let fail_add = true;
        const routes = stub_fetch_routes({
            "/json/streams/10": () => success_response({}),
            "/json/streams/11": () => success_response({}),
            "/json/streams/13": () =>
                fail_add
                    ? json_response(400, {result: "error", msg: "Nope", code: "BAD_REQUEST"})
                    : success_response({}),
        });
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        const {container} = rendered;
        const last_folder_id = (): string | null =>
            params_of(routes.mock.calls.at(-1)?.[1]).get("folder_id");
        choose_folder(container, 1);

        container
            .querySelector<HTMLButtonElement>(
                ":scope [data-stream-id='10'] [aria-label='Remove channel']",
            )!
            .click();
        await settle();
        expect(last_folder_id()).toBe("null");
        rendered.update((draft) => {
            draft.channels[10]!.folder_id = null;
        });
        expect(channel_names(container)).toEqual(["errors"]);

        container
            .querySelector<HTMLButtonElement>(
                ":scope [data-stream-id='11'] [aria-label='Move to another folder']",
            )!
            .click();
        flush();
        const items = [
            ...document.querySelectorAll<HTMLElement>(".folder-channel-menu [role=menuitem]"),
        ];
        expect(items.map((item) => item.textContent)).toEqual(["Information"]);
        items[0]!.click();
        await settle();
        expect(last_folder_id()).toBe("2");

        // Add social: the first try fails.
        const add_social = async (): Promise<void> => {
            container
                .querySelector<HTMLButtonElement>(":scope .folder-channels-add button")!
                .click();
            flush();
            const options = [...document.querySelectorAll<HTMLElement>("[role=option]")];
            expect(options.map((option) => option.textContent)).toEqual([
                "announce",
                "devel",
                "social",
            ]);
            options[2]!.click();
            await settle();
        };
        await add_social();
        expect(container.textContent).toContain("Failed adding channel to the folder: Nope");
        fail_add = false;
        await add_social();
        expect(last_folder_id()).toBe("1");
        expect(container.textContent).not.toContain("Nope");
    });

    it("keeps the focus when a channel leaves the list", async () => {
        const answers: ((response: Response) => void)[] = [];
        stub_fetch_routes({
            "/json/streams/10": async () =>
                new Promise((resolve) => {
                    answers.push(resolve);
                }),
        });
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        const {container} = rendered;
        choose_folder(container, 1);
        const remove_button = (stream_id: number): HTMLButtonElement =>
            container.querySelector<HTMLButtonElement>(
                `:scope [data-stream-id='${CSS.escape(String(stream_id))}'] [aria-label='Remove channel']`,
            )!;
        remove_button(10).focus();
        remove_button(10).click();
        flush();
        // It takes no second click, nor does what would send another
        // request, but none of them loses the focus.
        expect(document.activeElement).toBe(remove_button(10));
        remove_button(10).click();
        const menu_button = container.querySelector<HTMLButtonElement>(
            ":scope [data-stream-id='10'] [aria-label='Move to another folder']",
        )!;
        menu_button.click();
        const add_button = container.querySelector<HTMLButtonElement>(
            ":scope .folder-channels-add button",
        )!;
        add_button.click();
        flush();
        expect(document.querySelector(".folder-channel-menu, [role=option]")).toBeNull();
        expect([remove_button(10), menu_button, add_button].map(({disabled}) => disabled)).toEqual([
            false,
            false,
            false,
        ]);
        expect(answers).toHaveLength(1);
        answers[0]!(success_response({}));
        await settle();

        const take_out = async (stream_id: number): Promise<void> => {
            rendered!.update((draft) => {
                draft.channels[stream_id]!.folder_id = null;
            });
            await settle();
        };
        await take_out(10);
        expect(document.activeElement).toBe(remove_button(11));
        await take_out(11);
        expect(document.activeElement).toBe(add_button);
    });

    it("moves a channel that is dragged onto another folder", async () => {
        const routes = stub_fetch_routes({"/json/streams/12": () => success_response({})});
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        const {container} = rendered;
        const channel = container.querySelector("[data-stream-id='12']")!;
        const own_folder = container.querySelector("[data-channel-folder-id='2']")!;
        const other_folder = container.querySelector("[data-channel-folder-id='1']")!;
        drag(channel, "dragstart");
        expect(drag(own_folder, "dragover").defaultPrevented).toBe(false);
        expect(drag(other_folder, "dragover").defaultPrevented).toBe(true);
        expect(other_folder.classList).toContain("channel-folder-row-target");
        drag(other_folder, "dragleave");
        expect(other_folder.classList).not.toContain("channel-folder-row-target");
        drag(other_folder, "dragover");
        drag(other_folder, "drop");
        drag(channel, "dragend");
        await settle();
        expect(params_of(routes.mock.calls[0]?.[1]).get("folder_id")).toBe("1");
        expect(routes.mock.calls).toHaveLength(1);
        expect(container.querySelector(".channel-folder-row-target")).toBeNull();
    });

    it("adds a channel that is in no folder to an empty one", async () => {
        const routes = stub_fetch_routes({"/json/streams/13": () => success_response({})});
        const state = folder_state();
        state.unsubscribed_channels = {};
        rendered = render_with_app(() => <ChannelFoldersSection />, {state});
        const {container} = rendered;
        expect(container.querySelector(".folder-channels-title")!.textContent).toBe("No channels");
        expect(container.textContent).toContain("Not in a folder yet");
        button_with_text(container, "Add").click();
        await settle();
        expect(params_of(routes.mock.calls[0]?.[1]).get("folder_id")).toBe("2");
        rendered.update((draft) => {
            draft.channels[13]!.folder_id = 2;
        });
        expect(channel_names(container)).toEqual(["social"]);
        expect(container.textContent).not.toContain("Not in a folder yet");
    });

    it("says when every channel is in the folder", () => {
        const state = folder_state();
        state.channels = {};
        rendered = render_with_app(() => <ChannelFoldersSection />, {state});
        rendered.container
            .querySelector<HTMLButtonElement>(":scope .folder-channels-add button")!
            .click();
        flush();
        expect(document.querySelector(".settings-dropdown-empty")?.textContent).toBe(
            "No channels to add",
        );
    });

    it("filters the channels of a large folder", () => {
        const state = folder_state();
        for (let stream_id = 20; stream_id < 30; stream_id += 1) {
            state.channels[stream_id] = make_channel({
                stream_id,
                name: `team ${stream_id}`,
                folder_id: 2,
            });
        }
        rendered = render_with_app(() => <ChannelFoldersSection />, {state});
        const {container} = rendered;
        const filter = container.querySelector<HTMLInputElement>(".settings-filter-input")!;
        type_into(filter, "25");
        expect(channel_names(container)).toEqual(["team 25"]);
        type_into(filter, "zzz");
        expect(container.textContent).toContain("No matching channels.");
        choose_folder(container, 1);
        expect(container.querySelector(".settings-filter-input")).toBeNull();
    });

    it("moves a folder's channels out, then archives it", async () => {
        const routes = stub_fetch_routes({
            "/json/streams/10": () => success_response({}),
            "/json/streams/11": () => success_response({}),
            "/json/channel_folders/1": () => success_response({}),
        });
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        choose_folder(rendered.container, 1);
        button_with_text(rendered.container, "Delete folder").click();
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
        choose_folder(rendered.container, 1);
        button_with_text(rendered.container, "Delete folder").click();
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
        const handle = rendered.container.querySelector<HTMLButtonElement>(".row-move-handle")!;
        expect(handle.getAttribute("aria-label")).toBe("Move Information");
        handle.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
        await settle();
        expect(JSON.parse(params_of(routes.mock.calls[0]?.[1]).get("order")!)).toEqual([
            1, 2, 4, 3,
        ]);
    });

    it.each([
        {name: "a list", flex_direction: "column", past_middle: {clientY: 1}},
        {name: "a strip on a phone", flex_direction: "row", past_middle: {clientX: 1}},
    ])("reorders folders dragged in $name", async ({flex_direction, past_middle}) => {
        const routes = stub_fetch_routes({
            "/json/channel_folders": () => success_response({}),
        });
        rendered = render_with_app(() => <ChannelFoldersSection />, {state: folder_state()});
        const {container} = rendered;
        const information = container.querySelector("[data-channel-folder-id='2']")!;
        const engineering = container.querySelector("[data-channel-folder-id='1']")!;
        container.querySelector<HTMLElement>(".channel-folder-list")!.style.flexDirection =
            flex_direction;
        // Without a layout, every row's middle is at 0.
        drag(information, "dragstart");
        drag(engineering, "dragover", past_middle);
        expect(folder_names(container)).toEqual(["Engineering", "Information"]);
        expect(container.querySelector(".channel-folder-row-target")).toBeNull();
        drag(engineering, "drop");
        drag(information, "dragend");
        await settle();
        expect(routes.mock.calls.map(([url]) => request_url(url))).toEqual([
            "/json/channel_folders",
        ]);
        expect(JSON.parse(params_of(routes.mock.calls[0]?.[1]).get("order")!)).toEqual([
            1, 2, 4, 3,
        ]);
        expect(folder_names(container)).toEqual(["Engineering", "Information"]);
    });

    it("does not reorder on a server from before folder order", () => {
        const state = folder_state();
        state.realm.zulip_feature_level = 400;
        rendered = render_with_app(() => <ChannelFoldersSection />, {state});
        expect(rendered.container.querySelector(".row-move-handle")).toBeNull();
    });
});
