import {describe, expect, it} from "vitest";

import {build_emoji_data} from "../../src/emoji/emoji_data.ts";
import {
    get_next_emoji_coordinates,
    get_picker_catalog,
    get_picker_sections,
    get_visible_section,
} from "../../src/emoji/emoji_picker_catalog.ts";
import {make_realm_emoji, server_emoji_data} from "../fixtures/emoji_data.ts";

const data = build_emoji_data(server_emoji_data, {
    1: make_realm_emoji({id: "1", name: "parrot"}),
});

describe("get_picker_catalog", () => {
    it("puts frequently used emoji first and custom emoji last", () => {
        const sections = get_picker_catalog(data, [
            {emoji_type: "unicode_emoji", emoji_code: "1f419"},
            {emoji_type: "realm_emoji", emoji_code: "1"},
            {emoji_type: "zulip_extra_emoji", emoji_code: "zulip"},
            {emoji_type: "realm_emoji", emoji_code: "404"},
        ]);
        expect(sections.map((section) => section.name)).toEqual([
            "Frequently used",
            "Smileys & Emotion",
            "People & Body",
            "Animals & Nature",
            "Activities",
            "Travel & Places",
            "Objects",
            "Flags",
            "Custom",
        ]);
        expect(sections[0]!.emojis.map((e) => e.emoji_name)).toEqual([
            "octopus",
            "parrot",
            "zulip",
        ]);
        expect(sections.at(-1)!.emojis.map((e) => e.emoji_name)).toEqual(["parrot", "zulip"]);
    });

    it("leaves out an empty frequently used section", () => {
        expect(get_picker_catalog(data, [])[0]!.name).toBe("Smileys & Emotion");
    });
});

describe("get_picker_sections", () => {
    it("shows the catalog for a blank query, else the results", () => {
        expect(get_picker_sections(data, " ", [])[0]!.name).toBe("Smileys & Emotion");
        const [results] = get_picker_sections(data, "smile", []);
        expect(results!.name).toBe("Search results");
        expect(results!.emojis.map((e) => e.emoji_name)).toEqual(["smile", "slight_smile"]);
    });
});

describe("get_next_emoji_coordinates", () => {
    const sizes = [10, 16, 3];

    it("moves within a section", () => {
        expect(get_next_emoji_coordinates(sizes, {section: 0, index: 0}, 1)).toEqual({
            section: 0,
            index: 1,
        });
        expect(get_next_emoji_coordinates(sizes, {section: 0, index: 1}, 8)).toEqual({
            section: 0,
            index: 9,
        });
        expect(get_next_emoji_coordinates(sizes, {section: 1, index: 9}, -8)).toEqual({
            section: 1,
            index: 1,
        });
    });

    it("moves into the next section, keeping the column by rows", () => {
        expect(get_next_emoji_coordinates(sizes, {section: 0, index: 9}, 1)).toEqual({
            section: 1,
            index: 0,
        });
        expect(get_next_emoji_coordinates(sizes, {section: 0, index: 3}, 8)).toEqual({
            section: 1,
            index: 3,
        });
        expect(get_next_emoji_coordinates(sizes, {section: 1, index: 15}, 8)).toEqual({
            section: 2,
            index: 2,
        });
    });

    it("moves into the previous section's last row", () => {
        expect(get_next_emoji_coordinates(sizes, {section: 1, index: 0}, -1)).toEqual({
            section: 0,
            index: 9,
        });
        expect(get_next_emoji_coordinates(sizes, {section: 1, index: 1}, -8)).toEqual({
            section: 0,
            index: 9,
        });
        expect(get_next_emoji_coordinates(sizes, {section: 1, index: 4}, -8)).toEqual({
            section: 0,
            index: 4,
        });
        expect(get_next_emoji_coordinates(sizes, {section: 2, index: 2}, -8)).toEqual({
            section: 1,
            index: 10,
        });
    });

    it("stops at the ends", () => {
        expect(get_next_emoji_coordinates(sizes, {section: 0, index: 0}, -1)).toBeUndefined();
        expect(get_next_emoji_coordinates(sizes, {section: 2, index: 2}, 1)).toBeUndefined();
    });
});

describe("get_visible_section", () => {
    const offsets = [0, 300, 600];

    it("follows the middle of the view", () => {
        expect(get_visible_section(offsets, {scroll_top: 0, height: 200, scroll_height: 900})).toBe(
            0,
        );
        expect(
            get_visible_section(offsets, {scroll_top: 250, height: 200, scroll_height: 900}),
        ).toBe(1);
        expect(
            get_visible_section(offsets, {scroll_top: 150, height: 200, scroll_height: 900}),
        ).toBe(0);
        expect(
            get_visible_section(offsets, {scroll_top: 700, height: 200, scroll_height: 900}),
        ).toBe(2);
    });
});
