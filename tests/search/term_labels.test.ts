import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import {term_operand_label} from "../../src/search/term_labels.ts";

function label(term: NarrowCanonicalTerm): string {
    return term_operand_label(term, {
        channel: (id) => `channel ${id}`,
        person: (id) => `person ${id}`,
        empty_topic: "general chat",
    });
}

describe("term_operand_label", () => {
    beforeEach(() => {
        vi.useFakeTimers({now: new Date(2026, 2, 31, 12)});
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("names channels, people and topics", () => {
        expect(label({operator: "channel", operand: 9, negated: false})).toBe("channel 9");
        expect(label({operator: "dm", operand: [1, 2], negated: false})).toBe("person 1, person 2");
        expect(label({operator: "sender", operand: 1, negated: true})).toBe("person 1");
        expect(label({operator: "topic", operand: "lunch", negated: false})).toBe("lunch");
        expect(label({operator: "topic", operand: "", negated: false})).toBe("general chat");
        expect(label({operator: "near", operand: 5, negated: false})).toBe("5");
    });

    it("names the default dates", () => {
        const date_label = (operand: string): string =>
            label({operator: "date", operand, negated: false});
        expect(date_label("2026-03-31")).toBe("today");
        expect(date_label("2026-03-30")).toBe("yesterday");
        expect(date_label("2026-03-24")).toBe("a week ago");
        expect(date_label("2026-02-28")).toBe("a month ago");
        expect(date_label("2026-03-01")).toBe("2026-03-01");
    });
});
