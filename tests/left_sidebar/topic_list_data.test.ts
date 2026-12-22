import {expect, it} from "vitest";

import type {TopicListOptions} from "../../src/left_sidebar/topic_list_data.ts";
import {
    get_topic_list,
    matching_topic_state_filters,
    topic_matches_search_term,
} from "../../src/left_sidebar/topic_list_data.ts";
import {is_resolved} from "../../src/resolved_topic.ts";
import type {TopicSummary, VisibilityPolicy} from "../../src/state/types.ts";

// Topics named "topic 1" (newest) to "topic n" (oldest).
function make_topics(n: number): TopicSummary[] {
    return Array.from({length: n}, (_, i) => ({topic: `topic ${i + 1}`, max_message_id: n - i}));
}

function options(fields: Partial<TopicListOptions> = {}): TopicListOptions {
    return {
        active_topic: undefined,
        unread_count: () => 0,
        visibility_policy: () => undefined,
        channel_is_muted: false,
        topics_with_unread_mentions: new Set(),
        zoomed: false,
        search_term: "",
        empty_topic_display_name: "general chat",
        ...fields,
    };
}

function policies(
    by_topic: Record<string, VisibilityPolicy>,
): (topic: string) => VisibilityPolicy | undefined {
    return (topic) => by_topic[topic];
}

function names(topics: TopicSummary[], fields: Partial<TopicListOptions> = {}): string[] {
    return get_topic_list(topics, options(fields)).items.map((item) => item.topic);
}

it("shows the six most recent topics", () => {
    const list = get_topic_list(make_topics(9), options());
    expect(list.items.map((item) => item.topic)).toEqual([
        "topic 1",
        "topic 2",
        "topic 3",
        "topic 4",
        "topic 5",
        "topic 6",
    ]);
    expect(list.items[0]).toEqual({
        topic: "topic 1",
        latest_message_id: 9,
        unread_count: 0,
        is_active: false,
        is_muted: false,
        is_followed: false,
        is_unmuted_or_followed: false,
        contains_unread_mention: false,
    });
    expect(list.has_more).toBe(true);
    expect(get_topic_list(make_topics(6), options()).has_more).toBe(false);
});

it("adds older topics with unread messages up to ten topics", () => {
    const unread = new Set(["topic 2", "topic 7", "topic 9", "topic 10", "topic 11", "topic 12"]);
    const list = get_topic_list(
        make_topics(13),
        options({
            unread_count: (topic) => (unread.has(topic) ? 3 : 0),
            topics_with_unread_mentions: new Set(["topic 12"]),
        }),
    );
    expect(list.items.map((item) => [item.topic, item.unread_count])).toEqual([
        ["topic 1", 0],
        ["topic 2", 3],
        ["topic 3", 0],
        ["topic 4", 0],
        ["topic 5", 0],
        ["topic 6", 0],
        ["topic 7", 3],
        ["topic 9", 3],
        ["topic 10", 3],
        ["topic 11", 3],
    ]);
    // The topics left out still count their unread messages and
    // mentions.
    expect(list.more_unread_count).toBe(3);
    expect(list.more_unread_count_muted).toBe(false);
    expect(list.more_has_unread_mention).toBe(true);
});

it("shows every topic, muted ones too, when zoomed in", () => {
    const list = get_topic_list(
        make_topics(9),
        options({zoomed: true, visibility_policy: policies({"topic 8": "muted"})}),
    );
    expect(list.items).toHaveLength(9);
    expect(list.items[7]?.is_muted).toBe(true);
    expect(list.has_more).toBe(false);
});

it("leaves out muted topics, but counts none of their unreads", () => {
    const list = get_topic_list(
        make_topics(3),
        options({
            visibility_policy: policies({"topic 2": "muted"}),
            unread_count: () => 1,
            topics_with_unread_mentions: new Set(["topic 2"]),
        }),
    );
    expect(list.items.map((item) => item.topic)).toEqual(["topic 1", "topic 3"]);
    expect(list.has_more).toBe(true);
    expect(list.more_unread_count).toBe(0);
    // A mention counts even in a muted topic.
    expect(list.more_has_unread_mention).toBe(true);
    expect(
        names(make_topics(3), {visibility_policy: () => "muted", active_topic: "topic 2"}),
    ).toEqual(["topic 2"]);
});

it("marks followed, unmuted and mentioned topics", () => {
    const list = get_topic_list(
        make_topics(2),
        options({
            visibility_policy: policies({"topic 1": "followed", "topic 2": "unmuted"}),
            topics_with_unread_mentions: new Set(["topic 2"]),
        }),
    );
    expect(
        list.items.map((item) => [
            item.is_followed,
            item.is_unmuted_or_followed,
            item.contains_unread_mention,
        ]),
    ).toEqual([
        [true, true, false],
        [false, true, true],
    ]);
});

it("puts unmuted and followed topics first in a muted channel", () => {
    const visibility_policy = policies({"topic 8": "unmuted", "topic 9": "followed"});
    expect(names(make_topics(9), {channel_is_muted: true, visibility_policy})).toEqual([
        "topic 8",
        "topic 9",
        "topic 1",
        "topic 2",
        "topic 3",
        "topic 4",
    ]);
    // Zoomed in, the topics keep their order.
    expect(
        names(make_topics(9), {channel_is_muted: true, visibility_policy, zoomed: true})[0],
    ).toBe("topic 1");
});

it("counts muted unread messages in a muted channel with no others", () => {
    const visibility_policy = policies({"topic 8": "muted"});
    const unread_count = (topic: string): number => (topic === "topic 8" ? 2 : 0);
    const muted_channel = get_topic_list(
        make_topics(8),
        options({channel_is_muted: true, visibility_policy, unread_count}),
    );
    expect(muted_channel.more_unread_count).toBe(2);
    expect(muted_channel.more_unread_count_muted).toBe(true);
    const channel = get_topic_list(make_topics(8), options({visibility_policy, unread_count}));
    expect(channel.more_unread_count).toBe(0);
    expect(channel.more_unread_count_muted).toBe(false);
});

it("always shows the current topic, matched without regard to case", () => {
    const list = get_topic_list(make_topics(10), options({active_topic: "TOPIC 9"}));
    expect(list.items).toHaveLength(7);
    expect(list.items[6]).toMatchObject({topic: "topic 9", is_active: true});
});

it("puts a current topic with no messages first", () => {
    const list = get_topic_list(make_topics(2), options({active_topic: "new topic"}));
    expect(list.items.map((item) => [item.topic, item.is_active])).toEqual([
        ["new topic", true],
        ["topic 1", false],
        ["topic 2", false],
    ]);
});

it("shows only matching topics while filtering, as many as without", () => {
    const topics = [
        {topic: "lunch plans", max_message_id: 4},
        {topic: "", max_message_id: 3},
        {topic: "travel", max_message_id: 2},
        ...make_topics(9),
    ];
    expect(names(topics, {search_term: "pla"})).toEqual(["lunch plans"]);
    expect(names(topics, {search_term: "gen"})).toEqual([""]);
    expect(names(topics, {search_term: "topic"})).toHaveLength(6);
    expect(names(topics, {search_term: "topic", zoomed: true})).toHaveLength(9);
    // A current topic that does not match is left out, as in Zulip.
    expect(names(topics, {search_term: "pla", active_topic: "travel"})).toEqual(["lunch plans"]);
});

it("filters topics by whether they are resolved or followed", () => {
    const topics = [
        {topic: "✔ done", max_message_id: 3},
        {topic: "open", max_message_id: 2},
        {topic: "watched", max_message_id: 1},
    ];
    const fields = {zoomed: true, visibility_policy: policies({watched: "followed"})};
    expect(names(topics, {...fields, topic_state_filter: "is:resolved"})).toEqual(["✔ done"]);
    expect(names(topics, {...fields, topic_state_filter: "-is:resolved"})).toEqual([
        "open",
        "watched",
    ]);
    expect(names(topics, {...fields, topic_state_filter: "is:followed"})).toEqual(["watched"]);
    expect(names(topics, {...fields, topic_state_filter: "-is:followed"})).toEqual([
        "✔ done",
        "open",
    ]);
    expect(
        names(topics, {...fields, topic_state_filter: "-is:resolved", search_term: "wat"}),
    ).toEqual(["watched"]);
});

it("knows resolved topics by their prefix", () => {
    expect(is_resolved("✔ done")).toBe(true);
    expect(is_resolved("done ✔")).toBe(false);
});

it("matches the empty topic by its display name", () => {
    expect(topic_matches_search_term("", "general", "general chat")).toBe(true);
    expect(topic_matches_search_term("", "misc", "general chat")).toBe(false);
});

it("shows nothing for a channel with no topics", () => {
    expect(get_topic_list([], options())).toEqual({
        items: [],
        has_more: false,
        more_unread_count: 0,
        more_unread_count_muted: false,
        more_has_unread_mention: false,
    });
});

it("suggests topic filters once the filter has a colon", () => {
    expect(matching_topic_state_filters("is", undefined, true)).toEqual([]);
    expect(matching_topic_state_filters("is:", undefined, true)).toEqual([
        "-is:resolved",
        "is:resolved",
        "is:followed",
    ]);
    expect(matching_topic_state_filters("IS:F", undefined, true)).toEqual(["is:followed"]);
    expect(matching_topic_state_filters("-is:", undefined, true)).toEqual([
        "-is:resolved",
        "-is:followed",
    ]);
    // Without resolved topics, and without the current filter.
    expect(matching_topic_state_filters("is:", "is:followed", false)).toEqual([]);
    expect(matching_topic_state_filters("is:r", "is:resolved", true)).toEqual(["-is:resolved"]);
});
