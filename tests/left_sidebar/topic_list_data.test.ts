import {expect, it} from "vitest";

import {get_topic_list} from "../../src/left_sidebar/topic_list_data.ts";
import type {TopicSummary} from "../../src/state/types.ts";

// Topics named "topic 1" (newest) to "topic n" (oldest).
function make_topics(n: number): TopicSummary[] {
    return Array.from({length: n}, (_, i) => ({topic: `topic ${i + 1}`, max_message_id: n - i}));
}

function no_unreads(): number {
    return 0;
}

it("shows the six most recent topics", () => {
    const items = get_topic_list(make_topics(9), undefined, no_unreads);
    expect(items.map((item) => item.topic)).toEqual([
        "topic 1",
        "topic 2",
        "topic 3",
        "topic 4",
        "topic 5",
        "topic 6",
    ]);
    expect(items.every((item) => !item.is_active && item.unread_count === 0)).toBe(true);
});

it("adds older topics with unread messages up to ten topics", () => {
    const unread = new Set(["topic 2", "topic 7", "topic 9", "topic 10", "topic 11", "topic 12"]);
    const items = get_topic_list(make_topics(13), undefined, (topic) =>
        unread.has(topic) ? 3 : 0,
    );
    expect(items.map((item) => [item.topic, item.unread_count])).toEqual([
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
});

it("always shows the current topic, matched without regard to case", () => {
    const items = get_topic_list(make_topics(10), "TOPIC 9", no_unreads);
    expect(items).toHaveLength(7);
    expect(items[6]).toEqual({topic: "topic 9", unread_count: 0, is_active: true});
});

it("puts a current topic with no messages first", () => {
    const items = get_topic_list(make_topics(2), "new topic", no_unreads);
    expect(items.map((item) => [item.topic, item.is_active])).toEqual([
        ["new topic", true],
        ["topic 1", false],
        ["topic 2", false],
    ]);
});

it("shows nothing for a channel with no topics", () => {
    expect(get_topic_list([], undefined, no_unreads)).toEqual([]);
});
