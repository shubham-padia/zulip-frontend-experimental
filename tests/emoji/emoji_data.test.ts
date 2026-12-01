import {afterEach, describe, expect, it, vi} from "vitest";

import {
    build_emoji_data,
    emoji_reaction_details,
    fetch_server_emoji_data,
    zulip_emoji,
} from "../../src/emoji/emoji_data.ts";
import {make_realm_emoji, server_emoji_data} from "../fixtures/emoji_data.ts";
import {stub_fetch_sequence} from "../fixtures/server_payloads.ts";

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("fetch_server_emoji_data", () => {
    it("fetches and checks the data", async () => {
        const fetch_mock = stub_fetch_sequence([[200, server_emoji_data]]);
        const url = "http://localhost:9991/static/generated/emoji/emoji_api.json";
        await expect(fetch_server_emoji_data(url)).resolves.toEqual(server_emoji_data);
        expect(fetch_mock).toHaveBeenCalledWith(url, {});
        const signal = new AbortController().signal;
        stub_fetch_sequence([[200, server_emoji_data]]);
        await fetch_server_emoji_data(url, signal);
    });

    it("rejects a failed or malformed response", async () => {
        stub_fetch_sequence([
            [404, {}],
            [200, {code_to_names: {"1f600": "grinning"}}],
        ]);
        await expect(fetch_server_emoji_data("/emoji.json")).rejects.toThrow("HTTP 404");
        await expect(fetch_server_emoji_data("/emoji.json")).rejects.toThrow();
    });
});

describe("build_emoji_data", () => {
    it("puts Unicode emoji in the picker's categories, and custom emoji last", () => {
        const data = build_emoji_data(server_emoji_data, {
            "1": make_realm_emoji({id: "1", name: "green_tick"}),
            "2": make_realm_emoji({id: "2", name: "old", deactivated: true}),
        });
        expect(data.categories.map((category) => category.name)).toEqual([
            "Smileys & Emotion",
            "People & Body",
            "Animals & Nature",
            "Activities",
            "Travel & Places",
            "Objects",
            "Flags",
            "Custom",
        ]);
        expect(data.categories.at(-1)!.emojis.map((emoji) => emoji.name)).toEqual([
            "green_tick",
            "zulip",
        ]);
        expect(data.categories[0]!.emojis.map((emoji) => emoji.name)).toEqual([
            "grinning",
            "smile",
            "slight_smile",
            "partying_face",
            "heart",
            "100",
        ]);
        expect(data.emojis_by_name.get("+1")).toEqual({
            is_realm_emoji: false,
            name: "+1",
            aliases: ["+1", "thumbs_up", "like"],
            emoji_code: "1f44d",
        });
        expect(data.emojis_by_name.get("like")).toBeUndefined();
        expect(data.emojis_by_name.has("private_use")).toBe(false);
        expect(data.name_by_code.get("1f600")).toBe("grinning");
    });

    it("lets a custom emoji take a Unicode emoji's name", () => {
        const data = build_emoji_data(server_emoji_data, {
            "3": make_realm_emoji({id: "3", name: "octopus", still_url: "/still.png"}),
        });
        const octopus = data.emojis_by_name.get("octopus");
        expect(octopus).toMatchObject({is_realm_emoji: true, emoji_code: "3"});
        const animals = data.categories.find((category) => category.name === "Animals & Nature");
        expect(animals).toBeUndefined();
        expect(emoji_reaction_details(octopus!)).toEqual({
            emoji_name: "octopus",
            emoji_code: "3",
            reaction_type: "realm_emoji",
        });
        expect(emoji_reaction_details(zulip_emoji)).toEqual({
            emoji_name: "zulip",
            emoji_code: "zulip",
            reaction_type: "zulip_extra_emoji",
        });
        expect(emoji_reaction_details(data.emojis_by_name.get("tada")!)).toEqual({
            emoji_name: "tada",
            emoji_code: "1f389",
            reaction_type: "unicode_emoji",
        });
    });
});
