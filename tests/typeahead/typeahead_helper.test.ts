import {describe, expect, it} from "vitest";

import type {Channel, ChannelInfo} from "../../src/state/types.ts";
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

// Cases of sort_streams in web/tests/typeahead_helper.test.cjs in
// zulip/zulip.
describe("sort_streams, as in Zulip's tests", () => {
    const sorted = (
        channels: (Channel | ChannelInfo)[],
        query: string,
        selected_id?: number,
    ): string[] => sort_streams(channels, query, selected_id).map((channel) => channel.name);

    it("ranks by selection, pinning, activity and traffic", () => {
        const channels = [
            make_channel({stream_id: 101, name: "Dev"}),
            make_channel({stream_id: 102, name: "Docs", stream_weekly_traffic: 100}),
            make_channel({stream_id: 103, name: "Derp", is_muted: true}),
            make_channel({
                stream_id: 104,
                name: "Denmark",
                pin_to_top: true,
                stream_weekly_traffic: 100,
            }),
            make_channel({stream_id: 105, name: "dead", is_recently_active: false}),
            make_channel({stream_id: 106, name: "dead (almost)", stream_weekly_traffic: 2}),
        ];
        expect(sorted(channels, "d", 101)).toEqual([
            "Dev",
            "Denmark",
            "Docs",
            "dead (almost)",
            "Derp",
            "dead",
        ]);
    });

    it("ranks subscribed channels first among equally good matches", () => {
        const channels = [
            make_channel({stream_id: 301, name: "Dev", description: "Some devs"}),
            make_channel({stream_id: 302, name: "East", description: "Developing east"}),
            make_channel({stream_id: 303, name: "New", description: "No match"}),
            make_channel_info({stream_id: 304, name: "Derp", description: "Always derping"}),
            make_channel_info({stream_id: 305, name: "Ether", description: "Destroying ether"}),
            make_channel_info({stream_id: 306, name: "Mew", description: "Cat mews"}),
        ];
        expect(sorted(channels, "d")).toEqual(["Dev", "Derp", "East", "Ether", "New", "Mew"]);
    });

    it("ranks other channels by traffic", () => {
        const channels = [
            make_channel_info({stream_id: 401, name: "Dawn", stream_weekly_traffic: 5}),
            make_channel_info({stream_id: 402, name: "Dusk", stream_weekly_traffic: 50}),
        ];
        expect(sorted(channels, "d")).toEqual(["Dusk", "Dawn"]);
    });

    it("ranks archived channels last", () => {
        const channels = [
            make_channel({stream_id: 403, name: "archived and subscribed", is_archived: true}),
            make_channel({stream_id: 404, name: "unarchived and subscribed"}),
            make_channel_info({
                stream_id: 405,
                name: "archived and unsubscribed",
                is_archived: true,
            }),
            make_channel_info({stream_id: 406, name: "unarchived and unsubscribed"}),
        ];
        expect(sorted(channels, "and")).toEqual([
            "unarchived and subscribed",
            "unarchived and unsubscribed",
            "archived and subscribed",
            "archived and unsubscribed",
        ]);
    });
});
