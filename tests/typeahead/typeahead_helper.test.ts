import {describe, expect, it} from "vitest";

import {get_final_topic_display_name} from "../../src/topics.ts";
import type {SlashCommand} from "../../src/typeahead/typeahead_helper.ts";
import {
    compare_by_activity,
    compare_language,
    get_language_matcher,
    get_language_names,
    get_slash_matcher,
    get_stream_matcher,
    get_topic_matcher,
    sort_languages,
    sort_slash_commands,
    sort_streams,
} from "../../src/typeahead/typeahead_helper.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";

const realm = {realm_empty_topic_display_name: "general chat"};

describe("languages", () => {
    it("lists Pygments' languages", () => {
        expect(get_language_names()).toContain("python");
    });

    it("matches anywhere, without regard to case or diacritics", () => {
        const matcher = get_language_matcher("Ýth");
        expect(matcher("python")).toBe(true);
        expect(matcher("rust")).toBe(false);
    });

    it("ranks popular languages first, unknown ones last", () => {
        expect(compare_language("python", "abap")).toBeLessThan(0);
        expect(compare_language("abap", "python")).toBeGreaterThan(0);
        expect(compare_language("abap", "ada")).toBeLessThan(0);
        expect(compare_language("custom", "abap")).toBe(1);
        expect(compare_language("abap", "custom")).toBe(-1);
        expect(compare_language("custom", "custom2")).toBeLessThan(0);
    });

    it("puts the default language first and keeps one alias per language", () => {
        expect(sort_languages(["js", "javascript", "java", "c"], "j", "")).toEqual([
            "javascript",
            "java",
            "c",
        ]);
        expect(sort_languages(["js", "javascript", "java"], "j", "java")).toEqual([
            "java",
            "javascript",
        ]);
        expect(sort_languages(["javascript", "python", "custom"], "py", "java")).toEqual([
            "python",
            "javascript",
            "custom",
        ]);
    });
});

describe("slash commands", () => {
    const commands: SlashCommand[] = [
        {name: "todo", aliases: "", placeholder: "", info: ""},
        {name: "poll", aliases: "", placeholder: "", info: ""},
        {name: "me", aliases: "", placeholder: "", info: ""},
        {name: "dark", aliases: "night", placeholder: "", info: ""},
    ];

    it("matches names and aliases", () => {
        expect(commands.filter(get_slash_matcher("Ni")).map((c) => c.name)).toEqual(["dark"]);
        expect(commands.filter(get_slash_matcher("o")).map((c) => c.name)).toEqual([
            "todo",
            "poll",
        ]);
    });

    it("sorts matches first, by name", () => {
        expect(sort_slash_commands(commands.toReversed(), "").map((c) => c.name)).toEqual([
            "dark",
            "me",
            "poll",
            "todo",
        ]);
        expect(sort_slash_commands(commands, "").map((c) => c.name)).toEqual([
            "dark",
            "me",
            "poll",
            "todo",
        ]);
        expect(sort_slash_commands(commands, "p").map((c) => c.name)).toEqual([
            "poll",
            "dark",
            "me",
            "todo",
        ]);
    });
});

describe("channels", () => {
    const denmark = make_channel({stream_id: 1, name: "Denmark", description: "Danish things"});
    const design = make_channel({stream_id: 2, name: "design", pin_to_top: true});
    const devel = make_channel({stream_id: 3, name: "devel", is_muted: true});
    const verona = make_channel({stream_id: 4, name: "Verona", description: "The dev city"});
    const channels = [verona, devel, design, denmark];

    it("matches names without regard to case or diacritics", () => {
        expect(channels.filter(get_stream_matcher("DÉ")).map((c) => c.name)).toEqual([]);
        expect(channels.filter(get_stream_matcher("de")).map((c) => c.name)).toEqual([
            "devel",
            "design",
            "Denmark",
        ]);
    });

    it("ranks the selected, pinned and unmuted channels first", () => {
        expect(compare_by_activity(devel, design, 3)).toBeLessThan(0);
        expect(compare_by_activity(denmark, design, undefined)).toBeGreaterThan(0);
        expect(compare_by_activity(denmark, devel, undefined)).toBeLessThan(0);
        expect(compare_by_activity(denmark, verona, undefined)).toBeLessThan(0);
        // Channels the user is not subscribed to come last.
        const aarhus = make_channel_info({stream_id: 5, name: "Aarhus"});
        expect(compare_by_activity(aarhus, devel, undefined)).toBeGreaterThan(0);
    });

    it("ranks active channels, then busy ones, before the rest", () => {
        const quiet = make_channel({stream_id: 21, name: "a", is_recently_active: false});
        const muted = make_channel({stream_id: 22, name: "b", is_muted: true});
        const slow = make_channel({stream_id: 23, name: "c", stream_weekly_traffic: 2});
        const busy = make_channel({stream_id: 24, name: "d", stream_weekly_traffic: 90});
        const other = make_channel_info({stream_id: 25, name: "e", stream_weekly_traffic: 500});
        expect(sort_streams([other, quiet, muted, slow, busy], "x", undefined)).toEqual([
            busy,
            slow,
            muted,
            quiet,
            other,
        ]);
    });

    it("puts name matches before description matches", () => {
        expect(sort_streams(channels, "dev", undefined).map((c) => c.name)).toEqual([
            "devel",
            "Verona",
            "design",
            "Denmark",
        ]);
    });
});

describe("topics", () => {
    it("shows and matches the empty topic by its display name", () => {
        expect(get_final_topic_display_name("", realm)).toBe("general chat");
        expect(get_final_topic_display_name("lunch", realm)).toBe("lunch");
        expect(get_topic_matcher("gen", realm)("")).toBe(true);
        expect(get_topic_matcher("lu", realm)("Lunch")).toBe(true);
        expect(get_topic_matcher("Lünch", realm)("Lunch")).toBe(false);
    });
});
