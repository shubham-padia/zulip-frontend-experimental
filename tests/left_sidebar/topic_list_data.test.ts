import {expect, it} from "vitest";

import type {TopicListOptions} from "../../src/left_sidebar/topic_list_data.ts";
import {get_topic_list, topic_matches_search_term} from "../../src/left_sidebar/topic_list_data.ts";
import type {TopicSummary} from "../../src/state/types.ts";

// Topics named "topic 1" (newest) to "topic n" (oldest).
function make_topics(n: number): TopicSummary[] {
    return Array.from({length: n}, (_, i) => ({topic: `topic ${i + 1}`, max_message_id: n - i}));
}

function options(fields: Partial<TopicListOptions> = {}): TopicListOptions {
    return {
        active_topic: undefined,
        unread_count: () => 0,
        is_muted: () => false,
        show_all: false,
        search_term: "",
        empty_topic_display_name: "general chat",
        ...fields,
    };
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
    expect(list.items.every((item) => !item.is_active && item.unread_count === 0)).toBe(true);
    expect(list.has_more).toBe(true);
    expect(get_topic_list(make_topics(6), options()).has_more).toBe(false);
});

it("adds older topics with unread messages up to ten topics", () => {
    const unread = new Set(["topic 2", "topic 7", "topic 9", "topic 10", "topic 11", "topic 12"]);
    const list = get_topic_list(
        make_topics(13),
        options({unread_count: (topic) => (unread.has(topic) ? 3 : 0)}),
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
    // The topics left out still count their unread messages.
    expect(list.more_unread_count).toBe(3);
});

it("shows every topic when asked", () => {
    expect(names(make_topics(9), {show_all: true})).toHaveLength(9);
});

it("leaves out muted topics, but counts none of their unreads", () => {
    const list = get_topic_list(
        make_topics(3),
        options({is_muted: (topic) => topic === "topic 2", unread_count: () => 1}),
    );
    expect(list.items.map((item) => item.topic)).toEqual(["topic 1", "topic 3"]);
    expect(list.has_more).toBe(true);
    expect(list.more_unread_count).toBe(0);
    expect(names(make_topics(3), {is_muted: () => true, active_topic: "topic 2"})).toEqual([
        "topic 2",
    ]);
});

it("always shows the current topic, matched without regard to case", () => {
    const list = get_topic_list(make_topics(10), options({active_topic: "TOPIC 9"}));
    expect(list.items).toHaveLength(7);
    expect(list.items[6]).toEqual({topic: "topic 9", unread_count: 0, is_active: true});
});

it("puts a current topic with no messages first", () => {
    const list = get_topic_list(make_topics(2), options({active_topic: "new topic"}));
    expect(list.items.map((item) => [item.topic, item.is_active])).toEqual([
        ["new topic", true],
        ["topic 1", false],
        ["topic 2", false],
    ]);
});

it("shows only matching topics, and the current one, while filtering", () => {
    const topics = [
        {topic: "lunch plans", max_message_id: 4},
        {topic: "", max_message_id: 3},
        {topic: "travel", max_message_id: 2},
        ...make_topics(9),
    ];
    expect(names(topics, {search_term: "pla"})).toEqual(["lunch plans"]);
    expect(names(topics, {search_term: "gen"})).toEqual([""]);
    expect(names(topics, {search_term: "topic"})).toHaveLength(9);
    expect(names(topics, {search_term: "pla", active_topic: "travel"})).toEqual([
        "lunch plans",
        "travel",
    ]);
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
    });
});
