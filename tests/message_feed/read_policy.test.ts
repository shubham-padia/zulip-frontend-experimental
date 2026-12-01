import {describe, expect, it} from "vitest";

import {
    first_unread_message_id,
    narrow_can_mark_messages_read,
    not_marking_reason,
} from "../../src/message_feed/read_policy.ts";
import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import {make_app_state} from "../fixtures/app_state.ts";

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

describe("first_unread_message_id", () => {
    const state = make_app_state({
        current_user_id: 11,
        unread_channel_messages: {
            7: {stream_id: 9, topic: "Lunch"},
            5: {stream_id: 9, topic: "lunch"},
            3: {stream_id: 9, topic: "dinner"},
            2: {stream_id: 10, topic: "lunch"},
        },
        unread_direct_messages: {8: "8", 6: "8", 4: "8,12"},
    });

    it("finds the oldest unread message of a conversation", () => {
        expect(first_unread_message_id(topic, state)).toBe(5);
        expect(first_unread_message_id(dm, state)).toBe(6);
        expect(first_unread_message_id({kind: "dm", user_ids: [12, 8]}, state)).toBe(4);
        expect(first_unread_message_id({kind: "dm", user_ids: [9]}, state)).toBeUndefined();
        expect(first_unread_message_id(channel, state)).toBeUndefined();
    });
});
