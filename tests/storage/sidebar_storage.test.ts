// @vitest-environment jsdom

import {beforeEach, describe, expect, it, vi} from "vitest";

import {
    LEFT_SIDEBAR_WIDTH_KEY,
    SIDEBARS_STORAGE_KEY,
    load_hidden_sidebars,
    load_left_sidebar_width,
    save_hidden_sidebars,
    save_left_sidebar_width,
} from "../../src/storage/sidebar_storage.ts";

beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
});

describe("sidebar storage", () => {
    it("shows both sidebars when nothing is stored", () => {
        expect(load_hidden_sidebars()).toEqual({left: false, right: false});
    });

    it("keeps the hidden sidebars", () => {
        save_hidden_sidebars({left: true, right: false});
        expect(load_hidden_sidebars()).toEqual({left: true, right: false});
        save_hidden_sidebars({left: false, right: true});
        expect(load_hidden_sidebars()).toEqual({left: false, right: true});
    });

    it.each(["not json", "null", JSON.stringify({left: "yes", right: false})])(
        "ignores what is not valid: %s",
        (text) => {
            localStorage.setItem(SIDEBARS_STORAGE_KEY, text);
            expect(load_hidden_sidebars()).toEqual({left: false, right: false});
        },
    );

    it("works without storage", () => {
        vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
            throw new Error("blocked");
        });
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new Error("blocked");
        });
        expect(() => {
            save_hidden_sidebars({left: true, right: true});
        }).not.toThrow();
        expect(load_hidden_sidebars()).toEqual({left: false, right: false});
    });
});

describe("left sidebar width storage", () => {
    it("keeps the width, and that there is none", () => {
        expect(load_left_sidebar_width()).toBeUndefined();
        save_left_sidebar_width(320);
        expect(load_left_sidebar_width()).toBe(320);
        save_left_sidebar_width(undefined);
        expect(load_left_sidebar_width()).toBeUndefined();
    });

    it("ignores what is not a width", () => {
        localStorage.setItem(LEFT_SIDEBAR_WIDTH_KEY, '"wide"');
        expect(load_left_sidebar_width()).toBeUndefined();
    });
});
