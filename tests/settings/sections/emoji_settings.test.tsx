import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {EmojiSettings} from "../../../src/settings/sections/emoji_settings.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_realm_emoji, server_emoji_data} from "../../fixtures/emoji_data.ts";
import {make_user_group} from "../../fixtures/example_group.ts";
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

const revoke_url = vi.fn();

beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        this.open = false;
    });
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = revoke_url;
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

// Iago (11) is an administrator; Hamlet (8) is a member of the
// "members" group (14), which may add emoji.
function emoji_state(current_user_id = 11): ReturnType<typeof make_app_state> {
    return make_app_state({
        current_user_id,
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago", role: 200}),
            12: make_user({user_id: 12, full_name: "Othello", role: 600}),
        },
        user_groups: {14: make_user_group({id: 14, name: "role:members", members: [8, 11]})},
        settings_data: {realm_can_add_custom_emoji_group: 14},
        realm_emoji: {
            "1": make_realm_emoji({id: "1", name: "green_tick", author_id: 11}),
            "2": make_realm_emoji({id: "2", name: "octopus", author_id: 8}),
            "3": make_realm_emoji({id: "3", name: "old", deactivated: true}),
            "4": make_realm_emoji({id: "4", name: "ack", author_id: null}),
        },
    });
}

function row_names(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".emoji-settings-name")].map(
        (name) => name.textContent ?? "",
    );
}

describe("EmojiSettings", () => {
    beforeEach(() => {
        stub_fetch_routes({
            "/static/generated/emoji/emoji_api.json": () => json_response(200, server_emoji_data),
        });
    });

    it("lists the active custom emoji, sorted and filtered", async () => {
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        await settle();
        const {container} = rendered;
        expect(row_names(container)).toEqual(["ack", "green tick", "octopus"]);
        expect(container.textContent).toContain("Unknown author");
        // A custom emoji with a default emoji's name is marked.
        const octopus = container.querySelector("[data-emoji-name=octopus]")!;
        expect(octopus.querySelector(".emoji-settings-override-warning")).not.toBeNull();

        const author_sort = [...container.querySelectorAll(".settings-table-sort-button")][1]!;
        author_sort.dispatchEvent(new MouseEvent("click", {bubbles: true}));
        flush();
        expect(row_names(container)).toEqual(["green tick", "octopus", "ack"]);
        author_sort.dispatchEvent(new MouseEvent("click", {bubbles: true}));
        flush();
        expect(row_names(container)).toEqual(["ack", "octopus", "green tick"]);

        const filter = container.querySelector<HTMLInputElement>(".settings-filter-input")!;
        filter.value = "OCT";
        filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        expect(row_names(container)).toEqual(["octopus"]);
        filter.value = "zzz";
        filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        expect(container.textContent).toContain("No custom emojis match your current filter.");
    });

    it("starts with the user's own emoji when sorted by author", () => {
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state(8)});
        const {container} = rendered;
        const author_sort = [...container.querySelectorAll(".settings-table-sort-button")][1]!;
        author_sort.dispatchEvent(new MouseEvent("click", {bubbles: true}));
        flush();
        // King Hamlet's own emoji is before Iago's.
        expect(row_names(container)).toEqual(["octopus", "green tick", "ack"]);
    });

    it("updates live from realm_emoji events", () => {
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        rendered.update((draft) => {
            draft.realm_emoji["5"] = make_realm_emoji({id: "5", name: "zulip_heart"});
            const tick = draft.realm_emoji["1"];
            if (tick !== undefined) {
                tick.deactivated = true;
            }
        });
        expect(row_names(rendered.container)).toEqual(["ack", "octopus", "zulip heart"]);
        rendered.update((draft) => {
            draft.realm_emoji = {};
        });
        expect(rendered.container.textContent).toContain("There are no custom emoji.");
    });

    it("lets members deactivate only their own emoji, and guests add none", () => {
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state(8)});
        const {container} = rendered;
        const button = (name: string): HTMLButtonElement =>
            container.querySelector<HTMLButtonElement>(
                `[data-emoji-name=${CSS.escape(name)}] .settings-icon-button`,
            )!;
        expect(button("octopus").disabled).toBe(false);
        expect(button("green_tick").disabled).toBe(true);
        expect(button("ack").disabled).toBe(true);
        expect(container.textContent).toContain("Add a new emoji");
        rendered.dispose();

        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state(12)});
        expect(rendered.container.textContent).toContain(
            "You do not have permission to add custom emoji.",
        );
        expect(rendered.container.textContent).not.toContain("Add a new emoji");
    });

    it("deactivates an emoji after confirming", async () => {
        const routes = stub_fetch_routes({
            "/static/generated/emoji/emoji_api.json": () => json_response(200, server_emoji_data),
            "/json/realm/emoji/green_tick": () => success_response({}),
        });
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        rendered.container
            .querySelector<HTMLButtonElement>(
                ":scope [data-emoji-name=green_tick] .settings-icon-button",
            )!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Deactivate custom emoji?");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        const call = routes.mock.calls.find(([url]) => request_url(url).includes("green_tick"));
        expect(call?.[1]?.method).toBe("DELETE");
        expect(rendered.container.querySelector("dialog")).toBeNull();
    });

    it("uploads a new emoji, checking its name and image first", async () => {
        let gateway_down = true;
        const routes = stub_fetch_routes({
            "/static/generated/emoji/emoji_api.json": () => json_response(200, server_emoji_data),
            "/json/realm/emoji/lunch%20time": () =>
                gateway_down ? new Response("Bad gateway", {status: 502}) : success_response({}),
        });
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state(8)});
        await settle();
        const add = [...rendered.container.querySelectorAll("button")].find(
            (button) => button.textContent === "Add a new emoji",
        )!;
        add.click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        const submit = dialog.querySelector<HTMLButtonElement>("button[type=submit]")!;
        expect(submit.disabled).toBe(true);

        const file_input = dialog.querySelector<HTMLInputElement>("input[type=file]")!;
        const choose = (file: File): void => {
            Object.defineProperty(file_input, "files", {value: [file], configurable: true});
            file_input.dispatchEvent(new Event("change", {bubbles: true}));
            flush();
        };
        choose(new File(["x"], "notes.txt", {type: "text/plain"}));
        expect(dialog.textContent).toContain("File type is not supported.");
        choose(new File([new Uint8Array(6 * 1024 * 1024)], "big.png", {type: "image/png"}));
        expect(dialog.textContent).toContain("File size must be at most 5 MiB.");
        choose(new File(["png"], "lunch.png", {type: "image/png"}));
        expect(dialog.textContent).toContain("lunch.png");
        expect(dialog.querySelector<HTMLImageElement>(".emoji-upload-preview-image")!.src).toBe(
            "blob:preview",
        );

        const name = dialog.querySelector<HTMLInputElement>("#emoji-name-input")!;
        const type_name = (value: string): void => {
            name.value = value;
            name.dispatchEvent(new InputEvent("input", {bubbles: true}));
            flush();
        };
        type_name(" ".repeat(3));
        submit.click();
        await settle();
        expect(dialog.textContent).toContain("Failed: Emoji name is required.");
        type_name("green tick");
        submit.click();
        await settle();
        expect(dialog.textContent).toContain(
            "Failed: A custom emoji with this name already exists.",
        );
        type_name("smile");
        submit.click();
        await settle();
        expect(dialog.textContent).toContain("Only administrators can override default emoji.");

        type_name("lunch time");
        submit.click();
        await settle();
        // A proxy's error page is not JSON.
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe(
            "Could not save the change.",
        );
        gateway_down = false;
        submit.click();
        await settle();
        const call = routes.mock.calls.find(([url]) => request_url(url).includes("lunch"));
        expect(call?.[1]?.method).toBe("POST");
        const body = call?.[1]?.body;
        expect(body instanceof FormData && body.get("file-0") instanceof File).toBe(true);
        expect(rendered.container.querySelector("dialog")).toBeNull();
        expect(revoke_url).toHaveBeenCalledWith("blob:preview");
    });

    it("asks administrators before overriding a default emoji", async () => {
        const routes = stub_fetch_routes({
            "/static/generated/emoji/emoji_api.json": () => json_response(200, server_emoji_data),
            "/json/realm/emoji/smile": () => success_response({}),
        });
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        await settle();
        [...rendered.container.querySelectorAll("button")]
            .find((button) => button.textContent === "Add a new emoji")!
            .click();
        flush();
        let dialog = rendered.container.querySelector("dialog")!;
        const file_input = dialog.querySelector<HTMLInputElement>("input[type=file]")!;
        Object.defineProperty(file_input, "files", {
            value: [new File(["png"], "smile.png", {type: "image/png"})],
        });
        file_input.dispatchEvent(new Event("change", {bubbles: true}));
        const name = dialog.querySelector<HTMLInputElement>("#emoji-name-input")!;
        name.value = "smile";
        name.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Override default emoji?");
        expect(dialog.querySelector(".org-list-code")!.textContent).toBe(":smile:");
        expect(routes.mock.calls.some(([url]) => request_url(url).includes("/realm/emoji/"))).toBe(
            false,
        );
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(
            routes.mock.calls.some(([url]) => request_url(url).includes("/realm/emoji/smile")),
        ).toBe(true);
        expect(rendered.container.querySelector("dialog")).toBeNull();
    });
});
