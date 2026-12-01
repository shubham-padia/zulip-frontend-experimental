import {describe, expect, it} from "vitest";

import {
    get_topic_suggestions,
    should_suppress_topic_suggestions,
} from "../../src/compose/topic_suggestions.ts";

const realm = {realm_empty_topic_display_name: "general chat"};

function names(query: string, topics: string[]): string[] {
    return get_topic_suggestions(query, topics, realm).map(
        (option) => `${option.topic}${option.is_new ? " (new)" : ""}`,
    );
}

describe("get_topic_suggestions", () => {
    const topics = ["lunch plans", "release", "Lunch", "", "brunch"];

    it("shows nothing until the user types", () => {
        expect(names("", topics)).toEqual([]);
    });

    it("puts the typed name first when it is a new topic", () => {
        expect(names("lun", topics)).toEqual(["lun (new)", "lunch plans", "Lunch"]);
        expect(names("gen", topics)).toEqual(["gen (new)", ""]);
    });

    it("shows nothing when no topic matches", () => {
        expect(names("xyz", topics)).toEqual([]);
    });

    it("keeps an exact match in its place", () => {
        expect(names("Lunch", ["Lunch", "Lunch talk"])).toEqual(["Lunch", "Lunch talk"]);
    });

    it("shows at most 50 topics", () => {
        const many = Array.from({length: 60}, (_, i) => `topic ${i}`);
        expect(get_topic_suggestions("topic", many, realm)).toHaveLength(50);
    });
});

describe("should_suppress_topic_suggestions", () => {
    it("hides the list for a typed topic that nothing else matches", () => {
        expect(should_suppress_topic_suggestions("", ["a"], realm)).toBe(false);
        expect(should_suppress_topic_suggestions("release", ["release", "lunch"], realm)).toBe(
            true,
        );
        expect(should_suppress_topic_suggestions(" Release ", ["release"], realm)).toBe(true);
        expect(should_suppress_topic_suggestions("general chat", [""], realm)).toBe(true);
        expect(should_suppress_topic_suggestions("lunch", ["lunch", "lunch plans"], realm)).toBe(
            false,
        );
        expect(should_suppress_topic_suggestions("lun", ["lunch"], realm)).toBe(false);
    });
    it("suppresses through get_topic_suggestions", () => {
        expect(get_topic_suggestions("release", ["release"], realm)).toEqual([]);
    });
});
