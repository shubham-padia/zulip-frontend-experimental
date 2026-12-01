import {describe, expect, it} from "vitest";

import {can_mark_messages_read} from "../../src/message_feed/read_policy.ts";
import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";

const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
const denmark: Narrow = {kind: "channel", channel_id: 9};

function filter(...terms: NarrowCanonicalTerm[]): Narrow {
    return {kind: "filter", terms};
}

function is(operand: string, negated = false): NarrowCanonicalTerm {
    return {operator: "is", operand, negated};
}

function term(
    operator: "in" | "channels" | "search" | "has",
    operand: string,
    negated = false,
): NarrowCanonicalTerm {
    return {operator, operand, negated};
}

function id_term(operator: "sender" | "with" | "channel", operand: number): NarrowCanonicalTerm {
    return {operator, operand, negated: false};
}
describe("can_mark_messages_read", () => {
    it("marks messages read in views of whole conversations", () => {
        expect(can_mark_messages_read({kind: "combined_feed"})).toBe(true);
        expect(can_mark_messages_read(denmark)).toBe(true);
        expect(can_mark_messages_read(lunch)).toBe(true);
        expect(can_mark_messages_read({kind: "dm", user_ids: [8]})).toBe(true);
        expect(can_mark_messages_read(filter(is("dm")))).toBe(true);
        expect(can_mark_messages_read(filter(is("dm", true)))).toBe(true);
        expect(can_mark_messages_read(filter(is("dm"), id_term("with", 5)))).toBe(true);
        expect(can_mark_messages_read(filter(is("resolved")))).toBe(true);
        expect(can_mark_messages_read(filter(is("muted", true)))).toBe(true);
        expect(can_mark_messages_read(filter(term("in", "all")))).toBe(true);
        expect(can_mark_messages_read(filter(term("channels", "archived", true)))).toBe(true);
    });

    it("leaves messages unread in searches and partial views", () => {
        expect(can_mark_messages_read({kind: "mentions"})).toBe(false);
        expect(can_mark_messages_read({kind: "starred"})).toBe(false);
        expect(can_mark_messages_read({kind: "my_reactions"})).toBe(false);
        expect(can_mark_messages_read(filter(term("search", "x")))).toBe(false);
        expect(can_mark_messages_read(filter(is("resolved", true)))).toBe(false);
        expect(can_mark_messages_read(filter(is("muted")))).toBe(false);
        expect(can_mark_messages_read(filter(term("in", "home", true)))).toBe(false);
        expect(can_mark_messages_read(filter(term("channels", "archived")))).toBe(false);
        expect(can_mark_messages_read(filter(id_term("sender", 8)))).toBe(false);
        expect(can_mark_messages_read(filter(is("dm"), id_term("sender", 8)))).toBe(false);
    });
});
