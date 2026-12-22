import {describe, expect, it} from "vitest";

import type {ChannelClickOptions} from "../../src/left_sidebar/channel_click.ts";
import {channel_click_narrow} from "../../src/left_sidebar/channel_click.ts";

function options(overrides: Partial<ChannelClickOptions>): ChannelClickOptions {
    return {
        channel_id: 9,
        default_view: "top_topic",
        current_narrow: {kind: "combined_feed"},
        is_empty_topic_only: false,
        topics: [
            {topic: "lunch", unread_count: 0},
            {topic: "plans", unread_count: 3},
        ],
        ...overrides,
    };
}

const feed = {kind: "channel", channel_id: 9};

describe("channel_click_narrow", () => {
    it("opens the top topic by default", () => {
        const top = {kind: "topic", channel_id: 9, topic: "lunch"};
        expect(channel_click_narrow(options({}))).toEqual(top);
        // Also from the channel's own feed.
        expect(
            channel_click_narrow(options({current_narrow: {kind: "channel", channel_id: 9}})),
        ).toEqual(top);
    });

    it("opens the top unread topic, or else the top topic", () => {
        const default_view = "top_unread_topic";
        expect(channel_click_narrow(options({default_view}))).toEqual({
            kind: "topic",
            channel_id: 9,
            topic: "plans",
        });
        expect(
            channel_click_narrow(
                options({default_view, topics: [{topic: "lunch", unread_count: 0}]}),
            ),
        ).toEqual({kind: "topic", channel_id: 9, topic: "lunch"});
    });

    it("opens the channel feed when the setting says so", () => {
        expect(channel_click_narrow(options({default_view: "channel_feed"}))).toEqual(feed);
        expect(channel_click_narrow(options({default_view: "list_of_topics"}))).toBe(
            "list_of_topics",
        );
    });

    it("leads from a topic of the channel to its feed", () => {
        expect(
            channel_click_narrow(
                options({current_narrow: {kind: "topic", channel_id: 9, topic: "lunch"}}),
            ),
        ).toEqual(feed);
        // So does a search in the topic.
        expect(
            channel_click_narrow(
                options({
                    current_narrow: {
                        kind: "filter",
                        terms: [
                            {operator: "channel", operand: 9, negated: false},
                            {operator: "topic", operand: "lunch", negated: false},
                            {operator: "search", operand: "soup", negated: false},
                        ],
                    },
                }),
            ),
        ).toEqual(feed);
        // A topic of another channel does not count.
        expect(
            channel_click_narrow(
                options({current_narrow: {kind: "topic", channel_id: 10, topic: "lunch"}}),
            ),
        ).toEqual({kind: "topic", channel_id: 9, topic: "lunch"});
    });

    it("opens the only topic of a channel without topics", () => {
        expect(
            channel_click_narrow(
                options({is_empty_topic_only: true, default_view: "channel_feed"}),
            ),
        ).toEqual({kind: "topic", channel_id: 9, topic: ""});
    });

    it("asks for the topics of a channel without known topics", () => {
        expect(channel_click_narrow(options({topics: undefined}))).toBe("fetch_topics");
        expect(
            channel_click_narrow(options({topics: undefined, default_view: "channel_feed"})),
        ).toEqual(feed);
        // Known topics that are all muted lead to the feed.
        expect(channel_click_narrow(options({topics: []}))).toEqual(feed);
    });
});
