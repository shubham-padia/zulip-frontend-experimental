import {describe, expect, it} from "vitest";

import {
    narrow_can_mark_messages_read,
    not_marking_reason,
} from "../../src/message_feed/read_policy.ts";
import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";

function filter(...terms: [string, string, boolean?][]): Narrow {
    return {
        kind: "filter",
        terms: terms.map(([operator, operand, negated = false]): NarrowCanonicalTerm =>
            // Only operators with string operands are used here.
            ({operator: operator === "is" ? "is" : "in", operand, negated}),
        ),
    };
}

const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
const dm: Narrow = {kind: "dm", user_ids: [8]};
const channel: Narrow = {kind: "channel", channel_id: 9};
const combined_feed: Narrow = {kind: "combined_feed"};

describe("narrow_can_mark_messages_read", () => {
    it("allows the views that show whole conversations", () => {
        for (const narrow of [topic, dm, channel, combined_feed]) {
            expect(narrow_can_mark_messages_read(narrow, false)).toBe(true);
        }
        expect(narrow_can_mark_messages_read(filter(["is", "dm"]), false)).toBe(true);
        expect(narrow_can_mark_messages_read(filter(["is", "dm", true]), false)).toBe(true);
        expect(narrow_can_mark_messages_read(filter(["is", "resolved"]), false)).toBe(true);
        expect(narrow_can_mark_messages_read(filter(["in", "home"]), false)).toBe(true);
        expect(narrow_can_mark_messages_read(filter(["is", "muted", true]), false)).toBe(true);
    });

    it("does not allow searches or views opened at a message", () => {
        expect(narrow_can_mark_messages_read(filter(["is", "starred"]), false)).toBe(false);
        expect(narrow_can_mark_messages_read({kind: "mentions"}, false)).toBe(false);
        expect(narrow_can_mark_messages_read({kind: "starred"}, false)).toBe(false);
        expect(narrow_can_mark_messages_read({kind: "my_reactions"}, false)).toBe(false);
        expect(narrow_can_mark_messages_read(filter(["is", "dm"], ["is", "starred"]), false)).toBe(
            false,
        );
        expect(narrow_can_mark_messages_read(channel, true)).toBe(false);
        expect(narrow_can_mark_messages_read(combined_feed, true)).toBe(false);
        expect(narrow_can_mark_messages_read(topic, true)).toBe(true);
        expect(narrow_can_mark_messages_read(dm, true)).toBe(true);
    });
});

// As can_mark_messages_read in zulip/zulip's web/tests/filter.test.cjs
// (Apache-2.0): what narrows a view down makes it a search.
describe("Zulip's cases of views that do not mark messages as read", () => {
    const views: [string, NarrowCanonicalTerm[]][] = [
        ["every message", []],
        ["a channel", [{operator: "channel", operand: 9, negated: false}]],
        [
            "a topic",
            [
                {operator: "channel", operand: 9, negated: false},
                {operator: "topic", operand: "bar", negated: false},
            ],
        ],
        ["a conversation", [{operator: "dm", operand: [8], negated: false}]],
        ["a group conversation", [{operator: "dm", operand: [8, 12], negated: false}]],
        ["direct messages", [{operator: "is", operand: "dm", negated: false}]],
        ["in:all", [{operator: "in", operand: "all", negated: false}]],
        ["in:home", [{operator: "in", operand: "home", negated: false}]],
        ["is:muted", [{operator: "is", operand: "muted", negated: false}]],
    ];
    const narrowed_by = [false, true].flatMap((negated): NarrowCanonicalTerm[] => [
        {operator: "has", operand: "link", negated},
        {operator: "has", operand: "image", negated},
        {operator: "has", operand: "attachment", negated},
        {operator: "has", operand: "reaction", negated},
        {operator: "is", operand: "starred", negated},
        {operator: "is", operand: "mentioned", negated},
        {operator: "is", operand: "alerted", negated},
        {operator: "is", operand: "unread", negated},
        {operator: "search", operand: "keyword", negated},
    ]);
    narrowed_by.push({operator: "is", operand: "followed", negated: true});

    it.each(views)("%s, narrowed down further", (_name, terms) => {
        const marking = narrowed_by.filter((term) =>
            narrow_can_mark_messages_read({kind: "filter", terms: [...terms, term]}, false),
        );
        expect(marking).toEqual([]);
        // The resolved topics of all channels are whole conversations.
        expect(
            narrow_can_mark_messages_read(
                {
                    kind: "filter",
                    terms: [...terms, {operator: "is", operand: "resolved", negated: false}],
                },
                false,
            ),
        ).toBe(terms.length === 0);
    });

    it.each<[string, NarrowCanonicalTerm[]]>([
        ["all but a channel", [{operator: "channel", operand: 9, negated: true}]],
        [
            "all but a topic",
            [
                {operator: "channel", operand: 9, negated: false},
                {operator: "topic", operand: "bar", negated: true},
            ],
        ],
        ["all but a conversation", [{operator: "dm", operand: [8], negated: true}]],
        ["-in:home", [{operator: "in", operand: "home", negated: true}]],
        ["is:muted", [{operator: "is", operand: "muted", negated: false}]],
        ["an unknown in:", [{operator: "in", operand: "xxxxxxxxx", negated: false}]],
        ["an unknown -in:", [{operator: "in", operand: "xxxxxxxxx", negated: true}]],
    ])("%s", (_name, terms) => {
        expect(narrow_can_mark_messages_read({kind: "filter", terms}, false)).toBe(false);
    });
});

describe("not_marking_reason", () => {
    const reason = (
        narrow: Narrow,
        policy: "always" | "conversation_only" | "never",
        reading_prevented = false,
    ): string | undefined =>
        not_marking_reason({narrow, at_message: false, policy, reading_prevented});

    it("follows web_mark_read_on_scroll_policy", () => {
        expect(reason(channel, "always")).toBeUndefined();
        expect(reason(topic, "always")).toBeUndefined();
        expect(reason(channel, "conversation_only")).toBe("not_conversation_view");
        expect(reason(topic, "conversation_only")).toBeUndefined();
        expect(reason(dm, "conversation_only")).toBeUndefined();
        expect(reason(topic, "never")).toBe("setting_never");
    });

    it("explains a view that does not mark messages as read", () => {
        expect(reason(topic, "always", true)).toBe("view");
        expect(reason(filter(["is", "starred"]), "always")).toBe("view");
        // The setting comes first, as in the web app's banner.
        expect(reason(filter(["is", "starred"]), "never")).toBe("setting_never");
    });
});
