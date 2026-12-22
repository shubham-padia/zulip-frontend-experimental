import {expect, it} from "vitest";

import {topic_display_name, topic_key} from "../src/topics.ts";

it("names the empty topic as the realm does", () => {
    const realm = {realm_empty_topic_display_name: "general chat"};
    expect(topic_display_name("", realm)).toBe("general chat");
    expect(topic_display_name("lunch", realm)).toBe("lunch");
});

it("gives topics that differ in case the same key", () => {
    expect(topic_key(9, "Lunch")).toBe(topic_key(9, "lunch"));
    expect(topic_key(9, "lunch")).not.toBe(topic_key(10, "lunch"));
});
