import {describe, expect, it} from "vitest";

import {
    get_muted_narrow,
    is_outside_narrow,
    notice_after_send,
} from "../../src/compose/compose_notifications.ts";
import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import {
    make_app_state,
    make_channel,
    make_channel_message,
    make_direct_message,
} from "../fixtures/app_state.ts";

function make_state(): ReturnType<typeof make_app_state> {
    return make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
        },
        user_topics: {9: {muted: "muted"}, 10: {unmuted: "unmuted", followed: "followed"}},
        one_time_notices: {visibility_policy_banner: true},
    });
}

describe("get_muted_narrow", () => {
    it("names what hides the topic's new messages", () => {
        const state = make_state();
        expect(get_muted_narrow(9, "Muted", state)).toBe("topic");
        expect(get_muted_narrow(9, "lunch", state)).toBeUndefined();
        expect(get_muted_narrow(10, "lunch", state)).toBe("channel");
        expect(get_muted_narrow(10, "unmuted", state)).toBeUndefined();
        expect(get_muted_narrow(10, "followed", state)).toBeUndefined();
        expect(get_muted_narrow(99, "lunch", state)).toBeUndefined();
    });
});

describe("notice_after_send", () => {
    const sent = {message_id: 42, automatic_new_visibility_policy: undefined};

    it("says that sending followed or unmuted the topic, once", () => {
        const state = make_state();
        expect(
            notice_after_send(
                {message_id: 42, automatic_new_visibility_policy: "followed"},
                9,
                "muted",
                state,
            ),
        ).toEqual({
            kind: "automatic_new_visibility_policy",
            followed: true,
            message_id: 42,
            channel_id: 9,
            topic: "muted",
        });
        expect(
            notice_after_send(
                {message_id: 42, automatic_new_visibility_policy: "unmuted"},
                10,
                "lunch",
                state,
            ),
        ).toMatchObject({followed: false});
        state.one_time_notices = {};
        expect(
            notice_after_send(
                {message_id: 42, automatic_new_visibility_policy: "unmuted"},
                9,
                "muted",
                state,
            ),
        ).toBeUndefined();
    });

    it("offers to unmute a muted topic or a topic of a muted channel", () => {
        const state = make_state();
        expect(notice_after_send(sent, 9, "muted", state)).toEqual({
            kind: "unmute",
            muted_narrow: "topic",
            channel_id: 9,
            topic: "muted",
        });
        expect(notice_after_send(sent, 10, "lunch", state)).toMatchObject({
            muted_narrow: "channel",
        });
        expect(notice_after_send(sent, 9, "lunch", state)).toBeUndefined();
    });
});

describe("is_outside_narrow", () => {
    it("checks whether the view shows the message", () => {
        const state = make_state();
        const message = make_channel_message({id: 42, stream_id: 9, topic: "lunch"});
        expect(is_outside_narrow(message, {kind: "channel", channel_id: 9}, state)).toBe(false);
        expect(is_outside_narrow(message, {kind: "channel", channel_id: 10}, state)).toBe(true);
        expect(
            is_outside_narrow(message, {kind: "topic", channel_id: 9, topic: "plans"}, state),
        ).toBe(true);
        expect(is_outside_narrow(message, {kind: "combined_feed"}, state)).toBe(false);
        expect(
            is_outside_narrow(make_direct_message({id: 43}), {kind: "combined_feed"}, state),
        ).toBe(false);
    });

    it("leaves searches to the server", () => {
        const state = make_state();
        const message = make_channel_message({id: 42, stream_id: 9, topic: "lunch"});
        const terms: NarrowCanonicalTerm[] = [
            {operator: "search", operand: "pizza", negated: false},
        ];
        expect(is_outside_narrow(message, {kind: "filter", terms}, state)).toBe(false);
    });
});
