import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {create_gif_tool} from "../../src/compose/compose_gif_picker.tsx";
import type {GifProvider} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {AddMenuWith, add_menu_item, use_tool} from "../fixtures/compose_tools.tsx";
import {install_fake_intersection_observer, set_visibility} from "../fixtures/fake_intersection.ts";
import {json_response, stub_fetch_routes} from "../fixtures/fetch.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
    install_fake_intersection_observer();
    stub_popover_api();
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        this.open = false;
    });
    Element.prototype.scrollTo = vi.fn();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

async function settle(milliseconds = 0): Promise<void> {
    await vi.advanceTimersByTimeAsync(milliseconds);
    for (let step = 0; step < 5; step += 1) {
        await Promise.resolve();
        flush();
    }
}

function tenor_page(names: string[], next: string): unknown {
    return {
        results: names.map((name) => ({
            media_formats: {
                tinygif: {url: `https://media.tenor.com/${name}/tiny.gif`},
                mediumgif: {url: `https://media.tenor.com/${name}/medium.gif`},
            },
        })),
        next,
    };
}

function mount(
    options: {provider?: GifProvider | undefined; policy?: number; disabled?: boolean} = {},
): {blocks: [string, number][]; focused: () => number} {
    const blocks: [string, number][] = [];
    let focus_count = 0;
    const state = make_app_state();
    state.realm.gif_provider =
        "provider" in options ? options.provider : {name: "tenor", api_key: "key"};
    state.realm.realm_gif_rating_policy = options.policy ?? 2;
    rendered = render_with_app(
        () => (
            <AddMenuWith
                tools={() => [
                    create_gif_tool({
                        insert_block(syntax, padding) {
                            blocks.push([syntax, padding]);
                        },
                        focus() {
                            focus_count += 1;
                        },
                    }),
                ]}
            />
        ),
        {state},
    );
    return {blocks, focused: () => focus_count};
}

function picker(): HTMLDialogElement | null {
    return document.querySelector("dialog.gif-picker");
}

function requested_url(fetch_mock: ReturnType<typeof stub_fetch_routes>, index: number): URL {
    const input = fetch_mock.mock.calls[index]?.[0];
    return new URL(typeof input === "string" ? input : "about:blank");
}

function previews(): string[] {
    return [...document.querySelectorAll<HTMLImageElement>(".gif-picker-image")].map(
        (image) => image.src,
    );
}

describe("create_gif_tool", () => {
    it("shows only with a provider and GIFs allowed", () => {
        mount({provider: undefined});
        expect(add_menu_item("compose-gif-item")).toBeNull();
        rendered!.dispose();
        mount({policy: 0});
        expect(add_menu_item("compose-gif-item")).toBeNull();
        rendered!.update((draft) => {
            draft.realm.realm_gif_rating_policy = 1;
        });
        expect(add_menu_item("compose-gif-item")?.textContent).toBe("Add GIF");
    });

    it("shows featured GIFs, searches, and inserts the chosen one", async () => {
        const fetch_mock = stub_fetch_routes({
            "https://tenor.googleapis.com/v2/featured": () =>
                json_response(200, tenor_page(["a", "b"], "f2")),
            "https://tenor.googleapis.com/v2/search": () =>
                json_response(200, tenor_page(["cat"], "")),
        });
        const {blocks} = mount();
        use_tool("compose-gif-item");
        expect(picker()?.open).toBe(true);
        const search = document.querySelector<HTMLInputElement>(".gif-picker-search-input")!;
        expect(search.placeholder).toBe("Search Tenor");
        expect(document.activeElement).toBe(search);
        await settle();
        expect(previews()).toEqual([
            "https://media.tenor.com/a/tiny.gif",
            "https://media.tenor.com/b/tiny.gif",
        ]);
        expect(requested_url(fetch_mock, 0).searchParams.get("contentfilter")).toBe("medium");

        search.value = "cat";
        search.dispatchEvent(new InputEvent("input", {bubbles: true}));
        await settle(100);
        expect(fetch_mock).toHaveBeenCalledTimes(1);
        await settle(300);
        expect(fetch_mock).toHaveBeenCalledTimes(2);
        expect(previews()).toEqual(["https://media.tenor.com/cat/tiny.gif"]);

        document.querySelector<HTMLButtonElement>(".gif-picker-gif")!.click();
        flush();
        expect(blocks).toEqual([["[](https://media.tenor.com/cat/medium.gif)", 1]]);
        expect(picker()).toBeNull();
    });

    it("loads the next page at the end of the grid", async () => {
        const fetch_mock = stub_fetch_routes({
            "https://tenor.googleapis.com/v2/featured": () =>
                json_response(
                    200,
                    fetch_mock.mock.calls.length === 1
                        ? tenor_page(["a"], "f2")
                        : tenor_page(["b"], ""),
                ),
        });
        mount();
        use_tool("compose-gif-item");
        await settle();
        const sentinel = document.querySelector(".gif-picker-sentinel")!;
        set_visibility([[sentinel, 1]]);
        await settle();
        expect(requested_url(fetch_mock, 1).searchParams.get("pos")).toBe("f2");
        expect(previews()).toHaveLength(2);
        // After the last page, no more requests.
        set_visibility([[sentinel, 1]]);
        await settle();
        expect(fetch_mock).toHaveBeenCalledTimes(2);
    });

    it("says when nothing matches or the provider fails", async () => {
        stub_fetch_routes({
            "https://tenor.googleapis.com/v2/featured": () =>
                json_response(200, tenor_page([], "")),
        });
        mount();
        use_tool("compose-gif-item");
        await settle();
        expect(document.querySelector(".gif-picker-message")?.textContent).toBe("No results.");
        rendered!.dispose();
        document.body.replaceChildren();

        stub_fetch_routes({
            "https://tenor.googleapis.com/v2/featured": () => json_response(500, {}),
        });
        mount();
        use_tool("compose-gif-item");
        await settle();
        expect(document.querySelector(".gif-picker-message")?.textContent).toBe(
            "Could not load GIFs.",
        );
    });

    it("moves between GIFs with the arrow keys and back to the search", async () => {
        stub_fetch_routes({
            "https://tenor.googleapis.com/v2/featured": () =>
                json_response(200, tenor_page(["a", "b", "c"], "")),
        });
        mount();
        use_tool("compose-gif-item");
        await settle();
        const search = document.querySelector<HTMLInputElement>(".gif-picker-search-input")!;
        const gifs = [...document.querySelectorAll<HTMLButtonElement>(".gif-picker-gif")];
        search.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
        expect(document.activeElement).toBe(gifs[0]);
        gifs[0]!.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowRight", bubbles: true}));
        expect(document.activeElement).toBe(gifs[1]);
        gifs[1]!.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowLeft", bubbles: true}));
        gifs[0]!.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowLeft", bubbles: true}));
        expect(document.activeElement).toBe(search);
        gifs[2]!.focus();
        gifs[2]!.dispatchEvent(new KeyboardEvent("keydown", {key: "x", bubbles: true}));
        expect(document.activeElement).toBe(search);
    });

    it("closes on Esc, refocusing the message, without inserting", async () => {
        stub_fetch_routes({
            "https://tenor.googleapis.com/v2/featured": () =>
                json_response(200, tenor_page([], "")),
        });
        const {blocks, focused} = mount();
        use_tool("compose-gif-item");
        await settle();
        picker()!.dispatchEvent(new Event("cancel", {cancelable: true}));
        flush();
        expect(picker()).toBeNull();
        expect(focused()).toBe(1);
        expect(blocks).toEqual([]);
    });

    it("closes when the user goes to another view", () => {
        stub_fetch_routes({
            "https://tenor.googleapis.com/v2/featured": () =>
                json_response(200, tenor_page([], "")),
        });
        mount();
        use_tool("compose-gif-item");
        window.history.replaceState(null, "", "#recent");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        flush();
        expect(picker()).toBeNull();
    });

    it("shows GIPHY's attribution", () => {
        stub_fetch_routes({
            "https://api.giphy.com/v1/gifs/trending": () =>
                json_response(200, {data: [], pagination: {total_count: 0, count: 0, offset: 0}}),
        });
        mount({provider: {name: "giphy", api_key: "key"}});
        use_tool("compose-gif-item");
        expect(document.querySelector(".gif-picker-attribution")?.textContent).toBe(
            "Powered by GIPHY",
        );
        expect(
            document.querySelector<HTMLInputElement>(".gif-picker-search-input")!.placeholder,
        ).toBe("Filter");
    });
});
