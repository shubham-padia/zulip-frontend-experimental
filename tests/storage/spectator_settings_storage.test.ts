import {beforeEach, expect, it} from "vitest";

import {
    SPECTATOR_SETTINGS_KEY,
    load_spectator_settings,
    save_spectator_setting,
} from "../../src/storage/spectator_settings_storage.ts";

beforeEach(() => {
    localStorage.clear();
});

it("keeps each setting by its name", () => {
    expect(load_spectator_settings()).toEqual({});
    save_spectator_setting("color_scheme", 2);
    save_spectator_setting("web_font_size_px", 18);
    save_spectator_setting("color_scheme", 3);
    expect(load_spectator_settings()).toEqual({color_scheme: 3, web_font_size_px: 18});
});

it("ignores what it cannot read", () => {
    localStorage.setItem(SPECTATOR_SETTINGS_KEY, JSON.stringify({color_scheme: "dark"}));
    expect(load_spectator_settings()).toEqual({});
});
