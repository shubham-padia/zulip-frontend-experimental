import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {AppearanceControls} from "../../src/layout/appearance_controls.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {request_params, stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

type Controls = {
    container: HTMLElement;
    update: RenderedApp["update"];
    requests: Record<string, string>[];
    // The names of the choices, with the chosen one's between brackets.
    looks: () => string[];
    look: (name: string) => HTMLElement;
    fine_tune: HTMLElement;
    has_steppers: () => boolean;
    // The text of the short notice at the bottom of the window.
    notice: () => unknown;
};

function render_controls(
    user_settings: Record<string, unknown>,
    options: {in_menu?: boolean; respond?: () => Response} = {},
): Controls {
    const requests: Record<string, string>[] = [];
    stub_fetch_routes({
        "/json/settings"(init) {
            requests.push(request_params(init));
            return options.respond?.() ?? success_response({});
        },
    });
    const state = make_app_state();
    state.settings_data = {user_settings};
    rendered = render_with_app(() => <AppearanceControls in_menu={options.in_menu ?? false} />, {
        state,
    });
    const {container, update, state: shown_state} = rendered;
    const rows = (): HTMLElement[] => [
        ...container.querySelectorAll<HTMLElement>(".appearance-look"),
    ];
    const name_of = (row: HTMLElement): string =>
        row.querySelector(".appearance-look-label")!.textContent;
    return {
        container,
        update,
        requests,
        looks: () =>
            rows().map((row) =>
                row.getAttribute("aria-checked") === "true" ||
                row.querySelector("input")?.checked === true
                    ? `[${name_of(row)}]`
                    : name_of(row),
            ),
        look: (name) => rows().find((row) => name_of(row) === name)!,
        fine_tune: container.querySelector<HTMLElement>(".appearance-fine-tune")!,
        notice: () => hotkey_feedback(shown_state).current(),
        has_steppers: () => container.querySelector("[aria-label='Font size']") !== null,
    };
}

describe("the ready-made looks", () => {
    it("set the font size and the line spacing in one request", async () => {
        const {looks, look, requests, update} = render_controls({
            web_font_size_px: 16,
            web_line_height_percent: 140,
        });
        expect(looks()).toEqual(["Compact", "[Balanced]", "Relaxed"]);
        look("Compact").click();
        flush();
        // At once, before the server answers.
        expect(looks()).toEqual(["[Compact]", "Balanced", "Relaxed"]);
        await vi.waitFor(() => {
            expect(requests).toEqual([{web_font_size_px: "14", web_line_height_percent: "122"}]);
        });
        // Another client may change them too.
        update((draft) => {
            draft.settings_data = {
                user_settings: {web_font_size_px: 18, web_line_height_percent: 158},
            };
        });
        expect(looks()).toEqual(["Compact", "Balanced", "[Relaxed]"]);
    });

    it("are items of a menu, as the other controls", () => {
        const {container, fine_tune, looks, look} = render_controls({}, {in_menu: true});
        fine_tune.click();
        flush();
        const buttons = [...container.querySelectorAll("button")];
        // Three looks, "Fine-tune", three themes, and two times three
        // buttons for the exact values.
        expect(buttons.map((button) => button.getAttribute("role"))).toEqual([
            ...Array.from({length: 3}, () => "menuitemradio"),
            "menuitem",
            ...Array.from({length: 3}, () => "menuitemradio"),
            ...Array.from({length: 6}, () => "menuitem"),
        ]);
        // The menu's arrow keys move between these.
        expect(buttons.every((button) => button.matches(".navbar-menu-control"))).toBe(true);
        look("Relaxed").click();
        flush();
        expect(looks()).toEqual(["Compact", "Balanced", "[Relaxed]"]);
    });

    it("go back when the server refuses, and say why", async () => {
        const {looks, look, notice} = render_controls(
            {web_font_size_px: 16, web_line_height_percent: 140},
            {
                respond: () =>
                    Response.json(
                        {result: "error", code: "BAD_REQUEST", msg: "Nope"},
                        {status: 400},
                    ),
            },
        );
        look("Compact").click();
        flush();
        expect(looks()).toEqual(["[Compact]", "Balanced", "Relaxed"]);
        await vi.waitFor(() => {
            flush();
            expect(looks()).toEqual(["Compact", "[Balanced]", "Relaxed"]);
            expect(notice()).toEqual({kind: "failed", text: "Nope"});
        });
    });
});

it("says why a look was refused, also when the theme was changed since", async () => {
    let requests_seen = 0;
    const {container, look, looks, notice, requests} = render_controls(
        {web_font_size_px: 16, web_line_height_percent: 140},
        {
            respond() {
                requests_seen += 1;
                return requests_seen === 1
                    ? Response.json(
                          {result: "error", code: "BAD_REQUEST", msg: "Nope"},
                          {status: 400},
                      )
                    : success_response({});
            },
        },
    );
    look("Compact").click();
    container.querySelector<HTMLElement>("[aria-label='Dark theme']")!.click();
    await vi.waitFor(() => {
        expect(requests).toHaveLength(2);
        flush();
        expect(notice()).toEqual({kind: "failed", text: "Nope"});
    });
    expect(looks()).toEqual(["Compact", "[Balanced]", "Relaxed"]);
});

describe("Fine-tune", () => {
    it("keeps the size of its menu until the user pauses", () => {
        vi.useFakeTimers();
        document.documentElement.style.setProperty("--scaled-px", "1px");
        const {container, fine_tune} = render_controls({}, {in_menu: true});
        const menu = document.createElement("div");
        menu.className = "navbar-menu";
        container.before(menu);
        menu.append(container);
        fine_tune.click();
        flush();
        const held_size = (): string => menu.style.getPropertyValue("--scaled-px");
        expect(held_size()).toBe("");
        const increase = container.querySelector<HTMLElement>("[aria-label='Increase font size']")!;
        increase.click();
        expect(held_size()).toBe("1px");
        vi.advanceTimersByTime(500);
        increase.click();
        vi.advanceTimersByTime(500);
        expect(held_size()).toBe("1px");
        vi.advanceTimersByTime(500);
        expect(held_size()).toBe("");
        // It does not outlive the controls, as on a phone's You page.
        increase.click();
        expect(held_size()).toBe("1px");
        rendered!.dispose();
        rendered = undefined;
        expect(held_size()).toBe("");
        document.documentElement.style.removeProperty("--scaled-px");
    });

    it("shows the font size and line spacing, and hides them again", async () => {
        const {container, fine_tune, has_steppers, looks, requests} = render_controls({
            web_font_size_px: 16,
            web_line_height_percent: 140,
        });
        expect(has_steppers()).toBe(false);
        fine_tune.click();
        flush();
        expect(has_steppers()).toBe(true);
        expect(fine_tune.getAttribute("aria-expanded")).toBe("true");
        container.querySelector<HTMLElement>("[aria-label='Increase font size']")!.click();
        flush();
        expect(looks()).toEqual(["Compact", "Balanced", "Relaxed"]);
        await vi.waitFor(() => {
            expect(requests).toEqual([{web_font_size_px: "17"}]);
        });
        fine_tune.click();
        flush();
        expect(has_steppers()).toBe(false);
    });

    it("is open from the start for values of the user's own", () => {
        const {container, has_steppers, looks} = render_controls({
            web_font_size_px: 15,
            web_line_height_percent: 140,
        });
        expect(looks()).toEqual(["Compact", "Balanced", "Relaxed"]);
        expect(has_steppers()).toBe(true);
        const increase = container.querySelector<HTMLElement>("[aria-label='Increase font size']")!;
        increase.focus();
        increase.click();
        flush();
        // The button stays, though the values are now those of a look.
        expect(looks()).toEqual(["Compact", "[Balanced]", "Relaxed"]);
        expect(document.activeElement).toBe(increase);
        increase.click();
        flush();
        expect(looks()).toEqual(["Compact", "Balanced", "Relaxed"]);
    });
});

it("sets the theme", async () => {
    const {container, requests} = render_controls({color_scheme: 3});
    const themes = [
        ...container.querySelectorAll<HTMLInputElement>(
            ":scope .appearance-themes input[type=radio]",
        ),
    ];
    expect(themes.map((theme) => [theme.getAttribute("aria-label"), theme.checked])).toEqual([
        ["Automatic theme", false],
        ["Light theme", true],
        ["Dark theme", false],
    ]);
    themes[2]!.click();
    await vi.waitFor(() => {
        expect(requests).toEqual([{color_scheme: "2"}]);
    });
});
