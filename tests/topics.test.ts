// @vitest-environment jsdom

import {afterEach, expect, it} from "vitest";

import {set_language} from "../src/i18n.ts";
import {
    get_final_topic_display_name,
    is_topic_name_considered_empty,
    topic_key,
} from "../src/topics.ts";

afterEach(async () => {
    await set_language("en");
});

it("names the empty topic as the realm does", () => {
    const realm = {realm_empty_topic_display_name: "general chat"};
    expect(get_final_topic_display_name("", realm)).toBe("general chat");
    expect(get_final_topic_display_name("lunch", realm)).toBe("lunch");
});

it("translates the server's own name for the empty topic only", async () => {
    await set_language("de");
    const realm = {realm_empty_topic_display_name: "general chat"};
    expect(get_final_topic_display_name("", realm)).toBe("allgemeiner Chat");
    expect(is_topic_name_considered_empty("allgemeiner Chat", realm)).toBe(true);
    const custom = {realm_empty_topic_display_name: "misc"};
    expect(get_final_topic_display_name("", custom)).toBe("misc");
});

it("counts the empty topic's names as empty", () => {
    const realm = {realm_empty_topic_display_name: "misc"};
    for (const topic of ["", " ", "(no topic)", " misc "]) {
        expect(is_topic_name_considered_empty(topic, realm)).toBe(true);
    }
    expect(is_topic_name_considered_empty("general chat", realm)).toBe(false);
    expect(is_topic_name_considered_empty("Misc", realm)).toBe(false);
});

it("gives topics that differ in case the same key", () => {
    expect(topic_key(9, "Lunch")).toBe(topic_key(9, "lunch"));
    expect(topic_key(9, "lunch")).not.toBe(topic_key(10, "lunch"));
});
