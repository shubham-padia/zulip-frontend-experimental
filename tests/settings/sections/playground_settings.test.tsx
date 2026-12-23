import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {PlaygroundSettings} from "../../../src/settings/sections/playground_settings.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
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
    vi.useRealTimers();
});

async function settle(): Promise<void> {
    for (let step = 0; step < 3; step += 1) {
        await Promise.resolve();
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
    }
}

const playgrounds = [
    {id: 1, name: "Rust playground", pygments_language: "Rust", url_template: "https://r/{code}"},
    {id: 2, name: "Python REPL", pygments_language: "Python", url_template: "https://p/{code}"},
];

function playground_state(role = 200): ReturnType<typeof make_app_state> {
    return make_app_state({
        users: {11: make_user({user_id: 11, role})},
        settings_data: {realm_playgrounds: playgrounds},
    });
}

function languages(container: HTMLElement): string[] {
    return [...container.querySelectorAll(":scope tr[data-playground-id] td:first-child")].map(
        (cell) => cell.textContent ?? "",
    );
}

function type_into(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

describe("PlaygroundSettings", () => {
    it("lists playgrounds by language, sortable and filterable", () => {
        rendered = render_with_app(() => <PlaygroundSettings />, {state: playground_state()});
        const {container} = rendered;
        expect(languages(container)).toEqual(["Python", "Rust"]);
        const sort_buttons = container.querySelectorAll<HTMLButtonElement>(
            ".settings-table-sort-button",
        );
        sort_buttons[0]!.click();
        flush();
        expect(languages(container)).toEqual(["Rust", "Python"]);
        sort_buttons[1]!.click();
        flush();
        expect(languages(container)).toEqual(["Python", "Rust"]);
        type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, "rust p");
        expect(languages(container)).toEqual(["Rust"]);
        type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, "go");
        expect(container.textContent).toContain("No playgrounds match your current filter.");
    });

    it("updates live, and is read-only for members", () => {
        rendered = render_with_app(() => <PlaygroundSettings />, {state: playground_state(400)});
        expect(rendered.container.querySelector(".settings-banner")?.textContent).toBe(
            "Only organization administrators can edit these settings.",
        );
        expect(rendered.container.querySelector(".playground-add-form")).toBeNull();
        expect(rendered.container.querySelector(".settings-icon-button")).toBeNull();
        rendered.update((draft) => {
            draft.settings_data["realm_playgrounds"] = [];
        });
        expect(rendered.container.textContent).toContain("No playgrounds configured.");
    });

    it("adds a playground and clears the form, or shows the server's error", async () => {
        let fail = true;
        const routes = stub_fetch_routes({
            "/json/realm/playgrounds": () =>
                fail
                    ? json_response(400, {
                          result: "error",
                          msg: "Invalid URL template.",
                          code: "BAD_REQUEST",
                      })
                    : success_response({id: 3}),
        });
        rendered = render_with_app(() => <PlaygroundSettings />, {state: playground_state()});
        const form = rendered.container.querySelector<HTMLFormElement>(".playground-add-form")!;
        const inputs = form.querySelectorAll<HTMLInputElement>("input");
        type_into(inputs[0]!, "Go");
        type_into(inputs[1]!, "Go playground");
        type_into(inputs[2]!, "https://go.dev/play/?code={code}");
        const button = form.querySelector<HTMLButtonElement>(".playground-add-form-submit")!;
        button.focus();
        button.click();
        flush();
        // It keeps the focus while the request is on its way, and
        // takes no second click.
        expect(document.activeElement).toBe(button);
        button.click();
        await settle();
        expect(document.activeElement).toBe(button);
        expect(routes).toHaveBeenCalledOnce();
        expect(form.textContent).toContain("Failed: Invalid URL template.");
        expect(inputs[0]!.value).toBe("Go");

        fail = false;
        // jsdom's animation frames would stop for the tests after this
        // one if its interval were faked too.
        vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
        form.requestSubmit();
        await vi.advanceTimersByTimeAsync(0);
        flush();
        const params = routes.mock.calls[1]?.[1]?.body;
        expect(params instanceof URLSearchParams && params.get("pygments_language")).toBe("Go");
        expect(form.textContent).toContain("Custom playground added!");
        expect(inputs[0]!.value).toBe("");
        await vi.advanceTimersByTimeAsync(3000);
        flush();
        expect(form.textContent).not.toContain("Custom playground added!");
    });

    it("suggests languages by name and alias, and takes others", async () => {
        // jsdom does not lay out, so it has no scrollIntoView.
        Element.prototype.scrollIntoView = vi.fn();
        rendered = render_with_app(() => <PlaygroundSettings />, {state: playground_state()});
        const {container} = rendered;
        const input = container.querySelector<HTMLInputElement>("[role=combobox]")!;
        const options = (): string[] =>
            [...container.querySelectorAll("[role=option]")].map(({textContent}) => textContent);
        const press = (key: string): KeyboardEvent => {
            const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true});
            input.dispatchEvent(event);
            flush();
            return event;
        };

        input.click();
        flush();
        // The ones in view, and then the others.
        expect(options()).toHaveLength(10);
        await vi.waitFor(() => {
            flush();
            expect(options()).toHaveLength(50);
        });
        // The languages of the organization's playgrounds come first.
        expect(options()[0]).toBe("Rust (rust, rs)");

        type_into(input, "golang");
        expect(options()).toEqual(["Go (go, golang)", "Custom language: golang"]);
        press("ArrowDown");
        expect(press("Enter").defaultPrevented).toBe(true);
        expect(input.value).toBe("golang");
        expect(options()).toEqual([]);

        type_into(input, "gola");
        container.querySelector<HTMLElement>("[role=option]")!.click();
        flush();
        expect(input.value).toBe("Go");

        // Escape only closes the list, and Tab goes on.
        type_into(input, "my-lang");
        expect(options()).toEqual(["Custom language: my-lang"]);
        press("Escape");
        expect(options()).toEqual([]);
        expect(input.value).toBe("my-lang");
        type_into(input, "rust");
        expect(press("Tab").defaultPrevented).toBe(false);
        expect(input.value).toBe("Rust");
    });

    it("deletes a playground after confirming", async () => {
        const routes = stub_fetch_routes({
            "/json/realm/playgrounds/1": () => success_response({}),
        });
        rendered = render_with_app(() => <PlaygroundSettings />, {state: playground_state()});
        rendered.container
            .querySelector<HTMLButtonElement>(
                ":scope tr[data-playground-id='1'] .settings-icon-button",
            )!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Delete code playground?");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(routes.mock.calls[0]?.[1]?.method).toBe("DELETE");
        expect(rendered.container.querySelector("dialog")).toBeNull();
    });
});
