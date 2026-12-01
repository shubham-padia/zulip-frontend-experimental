import {describe, expect, it} from "vitest";

import {read_channel_folders} from "../../src/settings/api/channel_folders.ts";
import {read_channels, read_default_channel_ids} from "../../src/settings/api/channels.ts";
import {
    expand_url_template,
    linkify_example,
    read_linkifiers,
} from "../../src/settings/api/linkifiers.ts";
import {read_playgrounds} from "../../src/settings/api/playgrounds.ts";

describe("linkify_example", () => {
    it("links the matches of a linkifier, as the server would", () => {
        expect(
            linkify_example(
                "See #2468 and #13.",
                "#(?P<id>[0-9]+)",
                "https://github.com/zulip/zulip/issues/{id}",
            ),
        ).toEqual([
            {text: "See "},
            {text: "#2468", url: "https://github.com/zulip/zulip/issues/2468"},
            {text: " and "},
            {text: "#13", url: "https://github.com/zulip/zulip/issues/13"},
            {text: "."},
        ]);
    });

    it("shows text that does not match, or a pattern JavaScript cannot read, as is", () => {
        expect(linkify_example("nothing", "#(?P<id>[0-9]+)", "https://x/{id}")).toEqual([
            {text: "nothing"},
        ]);
        expect(linkify_example("#1", "(?P<id>[0-9]+", "https://x/{id}")).toEqual([{text: "#1"}]);
        expect(linkify_example("", "#(?P<id>[0-9]+)", "https://x/{id}")).toEqual([]);
        expect(linkify_example("ab", "x*", "https://x/")).toEqual([{text: "ab"}]);
    });
});

describe("expand_url_template", () => {
    it("expands simple and reserved expressions", () => {
        expect(
            expand_url_template("https://x/{repo}/{+path}?q={missing}", {
                repo: "a b",
                path: "c/d e",
            }),
        ).toBe("https://x/a%20b/c/d%20e?q=");
    });
});

describe("settings list readers", () => {
    it("read the register's lists, or empty ones", () => {
        const linkifier = {id: 1, pattern: "#(?P<id>[0-9]+)", url_template: "https://x/{id}"};
        const playground = {
            id: 2,
            name: "Rust playground",
            pygments_language: "Rust",
            url_template: "https://play.rust-lang.org/?code={code}",
        };
        expect(read_linkifiers({realm_linkifiers: [linkifier]})).toEqual([linkifier]);
        expect(read_linkifiers({})).toEqual([]);
        expect(read_playgrounds({realm_playgrounds: [playground]})).toEqual([playground]);
        expect(read_playgrounds({})).toEqual([]);
        expect(read_default_channel_ids({realm_default_streams: [3, 1]})).toEqual([3, 1]);
        expect(read_default_channel_ids({})).toEqual([]);
    });

    it("reads every channel by name, skipping ones of another shape", () => {
        const channel = (stream_id: number, name: string): Record<string, unknown> => ({
            stream_id,
            name,
            invite_only: false,
            is_web_public: false,
        });
        expect(
            read_channels({
                streams: [channel(1, "verona"), {stream_id: 2}, channel(3, "Denmark")],
            }).map((item) => item.name),
        ).toEqual(["Denmark", "verona"]);
        expect(read_channels({})).toEqual([]);
    });

    it("reads channel folders in order, or undefined from an older server", () => {
        const folder = (id: number, order?: number): Record<string, unknown> => ({
            id,
            name: `Folder ${id}`,
            description: "",
            rendered_description: "",
            is_archived: false,
            ...(order !== undefined && {order}),
        });
        expect(
            read_channel_folders({
                channel_folders: [folder(1, 2), folder(2, 0), folder(3, 2)],
            })?.map((item) => item.id),
        ).toEqual([2, 1, 3]);
        expect(
            read_channel_folders({channel_folders: [folder(5), folder(4)]})?.map((item) => item.id),
        ).toEqual([4, 5]);
        expect(read_channel_folders({})).toBeUndefined();
    });
});
