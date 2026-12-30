import {flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";
import * as z from "zod/mini";

import type {SettingsBinding} from "../../../src/settings/controls/settings_binding.tsx";
import {create_settings_binding} from "../../../src/settings/controls/settings_binding.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

type FontSize = {
    shown: () => number;
    choose: (value: number) => Promise<boolean>;
    // An event from the server.
    receive: (value: number) => void;
};

function render_font_size(responses: Promise<Response>[]): FontSize {
    stub_fetch_routes({
        "/json/settings": async () => await (responses.shift() ?? success_response({})),
    });
    const state = make_app_state();
    state.settings_data = {user_settings: {web_font_size_px: 16}};
    let binding: SettingsBinding | undefined;
    rendered = render_with_app(
        () => {
            const font_size = create_settings_binding("user", "test");
            binding = font_size;
            return <output>{font_size.value("web_font_size_px", z.number(), 16)}</output>;
        },
        {state},
    );
    const {container, update} = rendered;
    return {
        shown() {
            flush();
            return Number(container.querySelector("output")!.textContent);
        },
        choose: async (value) => await binding!.set("web_font_size_px", value),
        receive(value) {
            update((draft) => {
                draft.settings_data = {user_settings: {web_font_size_px: value}};
            });
        },
    };
}

it("follows the server after a change, also back to the value from before", async () => {
    const {shown, choose, receive} = render_font_size([]);
    const saved = choose(14);
    expect(shown()).toBe(14);
    expect(await saved).toBe(true);
    expect(shown()).toBe(14);
    receive(14);
    expect(shown()).toBe(14);
    receive(16);
    expect(shown()).toBe(16);
});

it("shows the newest of quick changes while the server confirms them", async () => {
    const last = Promise.withResolvers<Response>();
    const {shown, choose, receive} = render_font_size([
        Promise.resolve(success_response({})),
        last.promise,
    ]);
    const first = choose(17);
    const second = choose(18);
    expect(await first).toBe(true);
    receive(17);
    expect(shown()).toBe(18);
    receive(18);
    last.resolve(success_response({}));
    expect(await second).toBe(true);
    expect(shown()).toBe(18);
    receive(16);
    expect(shown()).toBe(16);
});

it("does not go back to an older of quick changes whose event comes late", async () => {
    const {shown, choose, receive} = render_font_size([]);
    const changes = [choose(17), choose(18), choose(16), choose(19)];
    await Promise.all(changes);
    for (const value of [17, 18, 16, 19]) {
        expect(shown()).toBe(19);
        receive(value);
    }
    expect(shown()).toBe(19);
    receive(17);
    expect(shown()).toBe(17);
});

it("follows the server after changes that end at the value from before", async () => {
    const {shown, choose, receive} = render_font_size([]);
    await Promise.all([choose(14), choose(16)]);
    receive(14);
    expect(shown()).toBe(16);
    receive(16);
    receive(14);
    expect(shown()).toBe(14);
});

it("follows another window that changed the setting while a change was saved", async () => {
    const answer = Promise.withResolvers<Response>();
    const {shown, choose, receive} = render_font_size([answer.promise]);
    const saved = choose(14);
    receive(14);
    receive(20);
    expect(shown()).toBe(14);
    answer.resolve(success_response({}));
    expect(await saved).toBe(true);
    expect(shown()).toBe(20);
});

it("keeps a newer change when an older one fails", async () => {
    const refused = Promise.withResolvers<Response>();
    const {shown, choose} = render_font_size([refused.promise]);
    const first = choose(14);
    const second = choose(18);
    expect(shown()).toBe(18);
    refused.resolve(
        Response.json({result: "error", code: "BAD_REQUEST", msg: "Nope"}, {status: 400}),
    );
    expect(await first).toBe(false);
    expect(shown()).toBe(18);
    expect(await second).toBe(true);
    expect(shown()).toBe(18);
});
