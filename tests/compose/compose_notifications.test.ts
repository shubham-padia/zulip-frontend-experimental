import {describe, expect, it} from "vitest";

import {
    get_muted_narrow,
    is_outside_narrow,
    notice_after_send,
    sent_message_conversation,
    should_jump_to_sent_message,
} from "../../src/compose/compose_notifications.ts";
import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";

function make_state(): ReturnType<typeof make_app_state> {
    return make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
        },
        user_topics: make_user_topics({
            9: {muted: "muted"},
            10: {unmuted: "unmuted", followed: "followed"},
        }),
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

describe("should_jump_to_sent_message", () => {
    const lunch = sent_message_conversation({kind: "channel", channel_id: 9, topic: "Lunch"}, 11)!;
    const dm = sent_message_conversation({kind: "dm", user_ids: [12, 8, 11]}, 11)!;

    it("names the conversation a message goes to", () => {
        expect(lunch).toEqual({kind: "topic", channel_id: 9, topic: "Lunch"});
        expect(dm).toEqual({kind: "dm", user_ids: [8, 12]});
        expect(
            sent_message_conversation({kind: "channel", channel_id: undefined, topic: "x"}, 11),
        ).toBeUndefined();
    });

    it("moves unless the view is the conversation, while the setting is on", () => {
        const state = make_state();
        expect(
            should_jump_to_sent_message(
                lunch,
                {kind: "topic", channel_id: 9, topic: "lunch"},
                state,
            ),
        ).toBe(false);
        expect(should_jump_to_sent_message(dm, {kind: "dm", user_ids: [8, 12]}, state)).toBe(false);
        for (const narrow of [
            undefined,
            {kind: "combined_feed"},
            {kind: "channel", channel_id: 9},
            {kind: "topic", channel_id: 9, topic: "dinner"},
            {kind: "dm", user_ids: [8]},
        ] satisfies (Narrow | undefined)[]) {
            expect(should_jump_to_sent_message(lunch, narrow, state)).toBe(true);
        }
        expect(should_jump_to_sent_message(dm, {kind: "dm", user_ids: [8]}, state)).toBe(true);
        state.user_settings.web_navigate_to_sent_message = false;
        expect(should_jump_to_sent_message(lunch, {kind: "combined_feed"}, state)).toBe(false);
    });
});
