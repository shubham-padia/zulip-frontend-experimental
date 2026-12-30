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

function tile(container: HTMLElement, name: string): HTMLElement {
    return container.querySelector<HTMLElement>(`[data-emoji-name=${CSS.escape(name)}]`)!;
}

function tile_names(container: HTMLElement): string[] {
    return Array.from(container.querySelectorAll(".emoji-tile-name"), (name) => name.textContent);
}

function button(container: HTMLElement, label: string): HTMLButtonElement | undefined {
    return [...container.querySelectorAll("button")].find(
        (element) => element.textContent === label || element.ariaLabel === label,
    );
}

function type_into(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

function filter_by(container: HTMLElement, value: string): void {
    type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, value);
}

function image(name: string): File {
    return new File(["png"], name, {type: "image/png"});
}

function choose_files(container: HTMLElement, files: File[]): void {
    const file_input = container.querySelector<HTMLInputElement>("input[type=file]")!;
    Object.defineProperty(file_input, "files", {value: files, configurable: true});
    file_input.dispatchEvent(new Event("change", {bubbles: true}));
    flush();
}

function may_drop(target: Element): boolean {
    const event = new Event("dragover", {bubbles: true, cancelable: true});
    target.dispatchEvent(event);
    return event.defaultPrevented;
}

function drop(target: Element, files: File[]): boolean {
    const event = new Event("drop", {bubbles: true, cancelable: true});
    Object.defineProperty(event, "dataTransfer", {value: {files}});
    target.dispatchEvent(event);
    flush();
    return event.defaultPrevented;
}

const emoji_data_route = {
    "/static/generated/emoji/emoji_api.json": (): Response => json_response(200, server_emoji_data),
};

function rate_limited(retry_after: number): Response {
    return json_response(429, {
        result: "error",
        msg: "API usage exceeded rate limit",
        code: "RATE_LIMIT_HIT",
        "retry-after": retry_after,
    });
}

function once_then_success(first: Response): () => Response {
    const responses = [first];
    return () => responses.pop() ?? success_response({});
}

// The names of the emoji in the requests so far.
function requested(routes: ReturnType<typeof stub_fetch_routes>, method: string): string[] {
    return routes.mock.calls
        .filter(
            ([url, init]) => request_url(url).includes("/realm/emoji/") && init?.method === method,
        )
        .map(([url]) => request_url(url).split("/").at(-1)!);
}

describe("EmojiSettings", () => {
    beforeEach(() => {
        stub_fetch_routes(emoji_data_route);
    });

    it("lists the active custom emoji, and filters them by name and person", async () => {
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        await settle();
        const {container} = rendered;
        expect(tile_names(container)).toEqual([":ack:", ":green_tick:", ":octopus:"]);
        expect(tile(container, "ack").textContent).toContain("Unknown author");
        expect(tile(container, "green_tick").textContent).toContain("You");
        // A custom emoji with a default emoji's name is marked.
        expect(tile(container, "octopus").querySelector(".emoji-tile-override")).not.toBeNull();

        filter_by(container, "Green T");
        expect(tile_names(container)).toEqual([":green_tick:"]);
        filter_by(container, "hamlet");
        expect(tile_names(container)).toEqual([":octopus:"]);
        filter_by(container, "zzz");
        expect(container.textContent).toContain("No custom emojis match your current filter.");
    });

    it("updates live from realm_emoji events", () => {
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        const {container, update} = rendered;
        tile(container, "green_tick").click();
        tile(container, "ack").click();
        flush();
        expect(button(container, "Remove 2")).toBeDefined();
        update((draft) => {
            draft.realm_emoji["5"] = make_realm_emoji({id: "5", name: "zulip_heart"});
            draft.realm_emoji["1"]!.deactivated = true;
        });
        expect(tile_names(container)).toEqual([":ack:", ":octopus:", ":zulip_heart:"]);
        expect(button(container, "Remove 1")).toBeDefined();
        update((draft) => {
            draft.realm_emoji = {};
        });
        expect(container.textContent).toContain("There are no custom emoji.");
    });

    it("lets members choose only their own emoji, and guests add none", () => {
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state(8)});
        const {container} = rendered;
        expect(tile(container, "octopus").querySelector("input[type=checkbox]")).not.toBeNull();
        expect(tile(container, "green_tick").getAttribute("href")).toContain("/emoji/images/1.png");
        expect(button(container, "Choose several")).toBeDefined();
        expect(button(container, "Add a new emoji")).toBeDefined();
        rendered.dispose();

        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state(12)});
        const guest = rendered.container;
        expect(guest.textContent).toContain("You do not have permission to add custom emoji.");
        expect(button(guest, "Choose several")).toBeUndefined();
        expect(button(guest, "Add a new emoji")).toBeUndefined();
        expect(may_drop(guest.querySelector(".emoji-settings")!)).toBe(false);
        expect(drop(guest.querySelector(".emoji-settings")!, [image("a.png")])).toBe(false);
        expect(guest.querySelector("dialog")).toBeNull();
    });

    it("deactivates several emoji together, and keeps chosen what failed", async () => {
        let is_allowed = false;
        const routes = stub_fetch_routes({
            ...emoji_data_route,
            "/json/realm/emoji/ack": () => success_response({}),
            "/json/realm/emoji/green_tick": () =>
                is_allowed
                    ? success_response({})
                    : json_response(400, {result: "error", msg: "Not now", code: "BAD_REQUEST"}),
        });
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        const {container} = rendered;
        button(container, "Choose several")!.click();
        flush();
        expect(button(container, "Remove 0")!.disabled).toBe(true);
        expect(document.activeElement).toBe(
            tile(container, "ack").querySelector("input[type=checkbox]"),
        );
        tile(container, "ack").click();
        flush();
        expect(container.querySelector(".emoji-bar-note")!.textContent).toBe(
            "Messages that have it keep it. This action cannot be undone.",
        );
        expect(container.querySelector(":scope .emoji-bar a")!.textContent).toBe("Open image");
        tile(container, "octopus").click();
        tile(container, "green_tick").click();
        tile(container, "octopus").click();
        flush();
        expect(container.querySelector(":scope .emoji-bar a")).toBeNull();
        button(container, "Remove 2")!.click();
        await settle();
        expect(requested(routes, "DELETE")).toEqual(["ack", "green_tick"]);
        expect(container.querySelector(".emoji-bar")!.textContent).toContain("Not now");

        is_allowed = true;
        button(container, "Remove 1")!.click();
        await settle();
        expect(requested(routes, "DELETE")).toEqual(["ack", "green_tick", "green_tick"]);
        expect(container.querySelector(".emoji-bar")).toBeNull();
    });

    it("deactivates no more once that is cancelled", async () => {
        const routes = stub_fetch_routes({
            ...emoji_data_route,
            "/json/realm/emoji/ack": () => success_response({}),
        });
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        const {container} = rendered;
        tile(container, "ack").click();
        tile(container, "octopus").click();
        flush();
        button(container, "Remove 2")!.click();
        flush();
        button(container, "Cancel")!.click();
        flush();
        tile(container, "green_tick").click();
        await settle();
        expect(requested(routes, "DELETE")).toEqual(["ack"]);
        // What the user chose since then stays chosen.
        expect(button(container, "Remove 1")).toBeDefined();
    });

    it("is done with emoji that someone else has deactivated", async () => {
        const gone = (): Response =>
            json_response(404, {
                result: "error",
                msg: "Emoji 'ack' does not exist",
                code: "BAD_REQUEST",
            });
        const routes = stub_fetch_routes({
            ...emoji_data_route,
            "/json/realm/emoji/ack": gone,
        });
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        const {container, update} = rendered;
        tile(container, "ack").click();
        tile(container, "octopus").click();
        flush();
        button(container, "Remove 2")!.click();
        update((draft) => {
            draft.realm_emoji["2"]!.deactivated = true;
        });
        await settle();
        expect(requested(routes, "DELETE")).toEqual(["ack"]);
        expect(container.querySelector(".emoji-bar")).toBeNull();
    });

    it("waits when the server is asked too much, until that is cancelled", async () => {
        const routes = stub_fetch_routes({
            ...emoji_data_route,
            "/json/realm/emoji/ack": once_then_success(rate_limited(0)),
            "/json/realm/emoji/green_tick": () => rate_limited(30),
        });
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        const {container} = rendered;
        tile(container, "ack").click();
        tile(container, "green_tick").click();
        flush();
        button(container, "Remove 2")!.click();
        await vi.waitFor(
            () => {
                expect(requested(routes, "DELETE")).toEqual(["ack", "ack", "green_tick"]);
            },
            {timeout: 4000},
        );
        button(container, "Cancel")!.click();
        await settle();
        tile(container, "octopus").click();
        flush();
        // Nothing is said of what the user cancelled.
        expect(container.querySelector(".emoji-bar-error")).toBeNull();
    });

    it("leaves the focus where the user has moved it", async () => {
        stub_fetch_routes({
            ...emoji_data_route,
            "/json/realm/emoji/ack": () => success_response({}),
        });
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        const {container} = rendered;
        tile(container, "ack").click();
        flush();
        button(container, "Remove 1")!.click();
        const filter = container.querySelector<HTMLInputElement>(".settings-filter-input")!;
        filter.focus();
        await settle();
        expect(container.querySelector(".emoji-bar")).toBeNull();
        expect(document.activeElement).toBe(filter);
    });

    it("draws the emoji near the screen, with room for the others", () => {
        vi.stubGlobal(
            "IntersectionObserver",
            class {
                observe = vi.fn();
                unobserve = vi.fn();
                disconnect = vi.fn();
            },
        );
        const state = emoji_state();
        state.realm_emoji = Object.fromEntries(
            Array.from({length: 100}, (_, index) => {
                const id = String(index + 1);
                return [id, make_realm_emoji({id, name: `emoji_${id}`, author_id: 11})];
            }),
        );
        rendered = render_with_app(() => <EmojiSettings />, {state});
        const {container} = rendered;
        expect(tile_names(container)).toHaveLength(36);
        const spacer = container.querySelector<HTMLElement>(".lazy-rows-spacer")!;
        expect(spacer.style.getPropertyValue("--lazy-spacer-rows")).toBe("64");
    });

    it("keeps what is chosen in view while filtering", () => {
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        const {container} = rendered;
        tile(container, "ack").click();
        filter_by(container, "octopus");
        expect(tile_names(container)).toEqual([":ack:", ":octopus:"]);
    });

    it("uploads again once the server allows it", async () => {
        const routes = stub_fetch_routes({
            ...emoji_data_route,
            "/json/realm/emoji/cake": once_then_success(rate_limited(0)),
        });
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        const {container} = rendered;
        choose_files(container, [image("cake.png")]);
        button(container, "Add 1")!.click();
        await vi.waitFor(
            () => {
                expect(container.querySelector("dialog")).toBeNull();
            },
            {timeout: 4000},
        );
        expect(requested(routes, "POST")).toEqual(["cake", "cake"]);
    });

    it("stops choosing with Cancel and Esc", () => {
        rendered = render_with_app(
            () => (
                <div role="dialog" aria-modal="true">
                    <EmojiSettings />
                </div>
            ),
            {state: emoji_state()},
        );
        const {container} = rendered;
        // Whether something took the key, before it closes the settings.
        const press_esc = (target: HTMLElement): boolean => {
            const event = new KeyboardEvent("keydown", {
                key: "Escape",
                bubbles: true,
                cancelable: true,
            });
            target.dispatchEvent(event);
            flush();
            return event.defaultPrevented;
        };
        const is_choosing = (): boolean => container.querySelector(".emoji-bar") !== null;
        tile(container, "ack").click();
        flush();
        button(container, "Cancel")!.click();
        flush();
        expect(is_choosing()).toBe(false);
        expect(document.activeElement).toBe(button(container, "Choose several"));

        tile(container, "ack").click();
        flush();
        expect(press_esc(tile(container, "ack"))).toBe(true);
        expect(is_choosing()).toBe(false);
        expect(press_esc(tile(container, "ack"))).toBe(false);

        // Also while it deactivates, and once the focus is lost.
        tile(container, "ack").click();
        flush();
        button(container, "Remove 1")!.click();
        flush();
        expect(press_esc(document.body)).toBe(true);
        expect(is_choosing()).toBe(false);
    });
});

describe("AddEmojiDialog", () => {
    function rows(dialog: HTMLElement): HTMLElement[] {
        return [...dialog.querySelectorAll<HTMLElement>(".new-emoji")];
    }

    function row_statuses(dialog: HTMLElement): string[] {
        return rows(dialog).map((row) => row.querySelector(".new-emoji-status")!.textContent);
    }

    function name_input(row: HTMLElement): HTMLInputElement {
        return row.querySelector<HTMLInputElement>("input")!;
    }

    it("names emoji after their files, and adds those without a problem", async () => {
        const routes = stub_fetch_routes({
            ...emoji_data_route,
            "/json/realm/emoji/slow_snail": () => success_response({}),
            "/json/realm/emoji/cake": () => success_response({}),
            "/json/realm/emoji/smile": () => success_response({}),
        });
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state()});
        await settle();
        const {container} = rendered;
        const picker_opened = vi.fn();
        container.querySelector("input[type=file]")!.addEventListener("click", picker_opened);
        button(container, "Add a new emoji")!.click();
        expect(picker_opened).toHaveBeenCalledOnce();
        choose_files(container, []);
        expect(container.querySelector("dialog")).toBeNull();

        choose_files(container, [
            image("Slow Snail.png"),
            image("octopus.png"),
            image("green tick.png"),
            image("smile.png"),
            new File(["x"], "notes.txt", {type: "text/plain"}),
            new File([new Uint8Array(6 * 1024 * 1024)], "big.png", {type: "image/png"}),
        ]);
        const dialog = container.querySelector("dialog")!;
        expect(dialog.querySelector("h2")!.textContent).toBe("4 new emoji");
        expect(
            rows(dialog).map(
                (row) =>
                    row.querySelector("input")?.value ??
                    row.querySelector(".new-emoji-file-name")?.textContent,
            ),
        ).toEqual(["slow_snail", "octopus", "green_tick", "smile", "notes.txt", "big.png"]);
        expect(row_statuses(dialog)).toEqual([
            "Free",
            "Taken: King Hamlet added it. Give this one another name.",
            "Taken: you added it. Give this one another name.",
            "Zulip has one with this name too. Yours takes its place.",
            "File type is not supported.",
            "File size must be at most 5 MiB.",
        ]);
        expect(document.activeElement).toBe(name_input(rows(dialog)[1]!));

        // More can be dropped on it, and some left out.
        drop(dialog.querySelector(".dialog-header")!, [image("cake.png")]);
        drop(dialog.querySelector(".new-emoji-list")!, []);
        button(rows(dialog)[5]!, "Leave out")!.click();
        flush();
        expect(document.activeElement).toBe(name_input(rows(dialog)[0]!));
        type_into(name_input(rows(dialog)[1]!), "ack");
        type_into(name_input(rows(dialog)[2]!), "slow snail");
        expect(row_statuses(dialog).slice(1, 3)).toEqual([
            "A custom emoji with this name already exists.",
            "Another one here has this name.",
        ]);

        button(dialog, "Add 3, leave out 3")!.click();
        await settle();
        await settle();
        expect(requested(routes, "POST")).toEqual(["slow_snail", "smile", "cake"]);
        const body = routes.mock.calls.at(-1)![1]!.body;
        expect(body instanceof FormData && body.get("file-0") instanceof File).toBe(true);
        expect(container.querySelector("dialog")).toBeNull();
        expect(revoke_url).toHaveBeenCalledWith("blob:preview");
    });

    it("tells what is wrong with a name", async () => {
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state(8)});
        await settle();
        const {container} = rendered;
        expect(may_drop(container.querySelector(".emoji-settings")!)).toBe(true);
        drop(container.querySelector(".emoji-settings")!, [image("絵.png")]);
        const dialog = container.querySelector("dialog")!;
        const [row] = rows(dialog);
        const status_for = (name: string): string => {
            type_into(name_input(row!), name);
            return row_statuses(dialog)[0]!;
        };
        expect(row_statuses(dialog)).toEqual(["Give it a name."]);
        expect(status_for("smile")).toBe("Only administrators can override default emoji.");
        expect(status_for("Eh")).toContain("must contain only lowercase English letters");
        expect(status_for("eh_")).toBe("Emoji names must end with either a letter or digit.");
        expect(button(dialog, "Add 0, leave out 1")!.disabled).toBe(true);
        expect(status_for("eh")).toBe("Free");
        expect(button(dialog, "Add 1")!.disabled).toBe(false);
        // An image that the browser can't show has a stand-in.
        row!.querySelector("img")!.dispatchEvent(new Event("error"));
        flush();
        expect(row!.querySelector("img")).toBeNull();
        button(row!, "Leave out")!.click();
        flush();
        expect(container.querySelector("dialog")).toBeNull();
    });

    it("keeps an emoji that the server refuses, with its reason", async () => {
        let is_gateway_down = true;
        const routes = stub_fetch_routes({
            ...emoji_data_route,
            "/json/realm/emoji/lunch": () =>
                is_gateway_down ? new Response("Bad gateway", {status: 502}) : success_response({}),
            "/json/realm/emoji/tea": () => success_response({}),
        });
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state(8)});
        const {container} = rendered;
        choose_files(container, [image("lunch.png"), image("tea.png")]);
        const dialog = container.querySelector("dialog")!;
        button(dialog, "Add 2")!.click();
        flush();
        expect(row_statuses(dialog)).toEqual(["Uploading…", "Free"]);
        // What is about to be sent stays as it is.
        expect(name_input(rows(dialog)[1]!).readOnly).toBe(true);
        expect(button(rows(dialog)[1]!, "Leave out")!.disabled).toBe(true);
        drop(dialog, [image("late.png")]);
        expect(rows(dialog)).toHaveLength(2);
        await settle();
        await settle();
        expect(requested(routes, "POST")).toEqual(["lunch", "tea"]);
        // A proxy's error page is not JSON.
        expect(row_statuses(dialog)).toEqual(["Could not save the change."]);

        is_gateway_down = false;
        button(dialog, "Add 1")!.click();
        await settle();
        expect(container.querySelector("dialog")).toBeNull();
    });

    it("sends no more once it is closed", async () => {
        const routes = stub_fetch_routes({
            ...emoji_data_route,
            "/json/realm/emoji/lunch": () => success_response({}),
        });
        rendered = render_with_app(() => <EmojiSettings />, {state: emoji_state(8)});
        const {container} = rendered;
        choose_files(container, [image("lunch.png"), image("tea.png")]);
        const dialog = container.querySelector("dialog")!;
        button(dialog, "Add 2")!.click();
        button(dialog, "Cancel")!.click();
        await settle();
        expect(requested(routes, "POST")).toEqual(["lunch"]);
    });
});
