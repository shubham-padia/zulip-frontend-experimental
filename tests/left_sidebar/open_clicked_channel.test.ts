// @vitest-environment jsdom

import {afterEach, describe, expect, it} from "vitest";

import {open_clicked_channel} from "../../src/left_sidebar/open_clicked_channel.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_fake_actions} from "../fixtures/fake_actions.ts";

afterEach(() => {
    window.location.hash = "";
});

// Where a click on Denmark leads. refresh_topics gives the fetched
// topics to the state, or fails.
async function click(
    default_view: AppState["user_settings"]["web_channel_default_view"],
    options: {topics?: string[]; fetched?: string[] | "offline"} = {},
): Promise<string> {
    window.location.hash = "";
    const to_summaries = (topics: string[]): AppState["topics"][number] =>
        topics.map((topic, index) => ({topic, max_message_id: 100 - index}));
    const state = make_app_state({
        topics: {9: to_summaries(options.topics ?? [])},
    });
    state.user_settings.web_channel_default_view = default_view;
    const actions = {
        ...make_fake_actions(),
        async refresh_topics() {
            await Promise.resolve();
            if (options.fetched === "offline") {
                throw new Error("offline");
            }
            state.topics[9] = to_summaries(options.fetched ?? []);
        },
    };
    await open_clicked_channel(9, {state, actions}, () => undefined);
    return window.location.hash;
}

describe("open_clicked_channel", () => {
    it("opens what the user chose", async () => {
        const topics = ["lunch", "dinner"];
        expect(await click("channel_feed", {topics})).toBe("#narrow/channel/9-Denmark");
        expect(await click("list_of_topics", {topics})).toMatch(/^#topics\/channel\/9-Denmark/);
        expect(await click("top_topic", {topics})).toBe("#narrow/channel/9-Denmark/topic/lunch");
    });

    it("fetches the topics first where it has none", async () => {
        expect(await click("top_topic", {fetched: ["breakfast"]})).toBe(
            "#narrow/channel/9-Denmark/topic/breakfast",
        );
    });

    it("opens the channel's feed when there are no topics, or no connection", async () => {
        const feed = "#narrow/channel/9-Denmark";
        expect(await click("top_topic", {fetched: []})).toBe(feed);
        expect(await click("top_topic", {fetched: "offline"})).toBe(feed);
    });
});
