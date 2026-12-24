import {describe, expect, it} from "vitest";

import {first_unread_message_id} from "../../src/message_feed/first_unread.ts";
import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState} from "../../src/state/types.ts";
import {add_unread, set_unread_mention} from "../../src/state/unread.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";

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

// Unread messages 30 and 40 in Denmark (9) > lunch, 20 in Denmark >
// dinner, 25 in Verona (10) > plays, and direct messages 10 with
// user 8 and 15 with users 8 and 12. The current user is 11.
function make_state(): AppState {
    const state = make_app_state();
    add_unread(state, 30, {stream_id: 9, topic: "lunch"});
    add_unread(state, 40, {stream_id: 9, topic: "Lunch"});
    add_unread(state, 20, {stream_id: 9, topic: "dinner"});
    add_unread(state, 25, {stream_id: 10, topic: "plays"});
    add_unread(state, 10, {conversation: "8"});
    add_unread(state, 15, {conversation: "8,12"});
    return state;
}

describe("first_unread_message_id", () => {
    it("finds the first unread message of a conversation, loaded or not", () => {
        const state = make_state();
        expect(first_unread_message_id(state, lunch)).toBe(30);
        expect(first_unread_message_id(state, {kind: "dm", user_ids: [8]})).toBe(10);
        expect(first_unread_message_id(state, {kind: "dm", user_ids: [8, 12]})).toBe(15);
        expect(first_unread_message_id(state, {kind: "dm", user_ids: [12]})).toBeUndefined();
        expect(
            first_unread_message_id(state, {kind: "topic", channel_id: 9, topic: "x"}),
        ).toBeUndefined();
    });

    it("uses a loaded message rather than its unread place", () => {
        const state = make_state();
        // The message moved to another topic, as its event says.
        state.messages[30] = make_channel_message({id: 30, topic: "moved", is_read: false});
        expect(first_unread_message_id(state, lunch)).toBe(40);
    });

    it("skips muted topics in a channel, and muted ones in the combined feed", () => {
        const state = make_state();
        expect(first_unread_message_id(state, denmark)).toBe(20);
        state.user_topics = make_user_topics({9: {dinner: "muted"}});
        expect(first_unread_message_id(state, denmark)).toBe(30);
        expect(first_unread_message_id(state, {kind: "combined_feed"})).toBe(10);
        // A muted topic's own view opens at its first unread message.
        expect(
            first_unread_message_id(state, {kind: "topic", channel_id: 9, topic: "dinner"}),
        ).toBe(20);
    });

    it("skips muted channels in the combined feed", () => {
        const state = make_state();
        state.unread_direct_messages = {};
        state.unread_message_ids = {20: true, 25: true, 30: true, 40: true};
        state.channels[9] = make_channel({stream_id: 9, name: "Denmark", is_muted: true});
        expect(first_unread_message_id(state, {kind: "combined_feed"})).toBe(25);
        state.user_topics = make_user_topics({9: {lunch: "unmuted"}});
        expect(first_unread_message_id(state, {kind: "combined_feed"})).toBe(25);
        state.channels[10] = make_channel({stream_id: 10, name: "Verona", is_muted: true});
        expect(first_unread_message_id(state, {kind: "combined_feed"})).toBe(30);
    });

    it("finds the first unread mention in the Mentions view", () => {
        const state = make_state();
        expect(first_unread_message_id(state, {kind: "mentions"})).toBeUndefined();
        set_unread_mention(state, 40, true);
        set_unread_mention(state, 25, true);
        expect(first_unread_message_id(state, {kind: "mentions"})).toBe(25);
    });

    it("opens views of starred messages, reactions and searches at the newest", () => {
        const state = make_state();
        expect(first_unread_message_id(state, {kind: "starred"})).toBeUndefined();
        expect(first_unread_message_id(state, {kind: "my_reactions"})).toBeUndefined();
        expect(first_unread_message_id(state, filter(term("search", "lunch")))).toBeUndefined();
        expect(
            first_unread_message_id(state, filter(id_term("sender", 8), term("has", "link"))),
        ).toBeUndefined();
        expect(first_unread_message_id(state, filter(is("dm"), is("starred")))).toBeUndefined();
        expect(first_unread_message_id(state, filter(is("resolved", true)))).toBeUndefined();
    });

    it("opens filters with an is: term at their first unread message", () => {
        const state = make_state();
        expect(first_unread_message_id(state, filter(is("dm")))).toBe(10);
        expect(first_unread_message_id(state, filter(is("dm", true)))).toBe(20);
        expect(first_unread_message_id(state, filter(is("unread"), id_term("channel", 10)))).toBe(
            25,
        );
    });
});
