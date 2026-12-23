import {describe, expect, it} from "vitest";

import type {TypingRecipient} from "../../src/api/typing.ts";
import {create_typing_status, typing_recipient} from "../../src/compose/compose_typing.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {system_group_ids} from "../fixtures/example_group.ts";

describe("typing_recipient", () => {
    const state = make_app_state();

    it("names the direct message recipients, sorted", () => {
        expect(typing_recipient({kind: "dm", user_ids: [12, 8]}, "hi", state)).toEqual({
            type: "direct",
            user_ids: [8, 12],
        });
    });

    it("names the channel and topic", () => {
        expect(
            typing_recipient({kind: "channel", channel_id: 9, topic: "lunch"}, "hi", state),
        ).toEqual({type: "stream", stream_id: 9, topic: "lunch"});
    });

    it("has no recipient for an empty box or an incomplete recipient", () => {
        expect(typing_recipient({kind: "dm", user_ids: [8]}, "", state)).toBeUndefined();
        expect(typing_recipient({kind: "dm", user_ids: []}, "hi", state)).toBeUndefined();
        expect(
            typing_recipient({kind: "channel", channel_id: undefined, topic: "a"}, "hi", state),
        ).toBeUndefined();
        expect(
            typing_recipient({kind: "channel", channel_id: 404, topic: "a"}, "hi", state),
        ).toBeUndefined();
    });

    it("allows the empty topic only where the channel does", () => {
        expect(typing_recipient({kind: "channel", channel_id: 9, topic: ""}, "hi", state)).toEqual({
            type: "stream",
            stream_id: 9,
            topic: "",
        });
        const strict = make_app_state({
            channels: {9: make_channel({stream_id: 9, topics_policy: "disable_empty_topic"})},
        });
        expect(
            typing_recipient({kind: "channel", channel_id: 9, topic: ""}, "hi", strict),
        ).toBeUndefined();
    });

    it("has no recipient in a channel where the user may not post", () => {
        const state = make_app_state();
        state.channels[9]!.can_send_message_group = system_group_ids.nobody;
        expect(
            typing_recipient({kind: "channel", channel_id: 9, topic: "a"}, "hi", state),
        ).toBeUndefined();
    });

    it("respects the user's settings", () => {
        const quiet = make_app_state();
        quiet.user_settings.send_private_typing_notifications = false;
        quiet.user_settings.send_stream_typing_notifications = false;
        expect(typing_recipient({kind: "dm", user_ids: [8]}, "hi", quiet)).toBeUndefined();
        expect(
            typing_recipient({kind: "channel", channel_id: 9, topic: "a"}, "hi", quiet),
        ).toBeUndefined();
    });
});

describe("create_typing_status", () => {
    function setup(): {
        update: (to: TypingRecipient | undefined) => void;
        advance: (milliseconds: number) => void;
        notifications: [TypingRecipient, string][];
    } {
        let now = 1000;
        let timers: {at: number; callback: () => void; id: number}[] = [];
        let next_id = 1;
        const notifications: [TypingRecipient, string][] = [];
        const status = create_typing_status({
            now: () => now,
            notify(to, op) {
                notifications.push([to, op]);
            },
            set_timeout(callback, milliseconds) {
                next_id += 1;
                timers.push({at: now + milliseconds, callback, id: next_id});
                return next_id;
            },
            clear_timeout(timer) {
                timers = timers.filter((other) => other.id !== timer);
            },
        });
        return {
            update(to) {
                status.update(to, {started_wait: 10_000, stopped_wait: 5000});
            },
            advance(milliseconds) {
                now += milliseconds;
                const due = timers.filter((timer) => timer.at <= now);
                timers = timers.filter((timer) => timer.at > now);
                for (const timer of due) {
                    timer.callback();
                }
            },
            notifications,
        };
    }

    const dm: TypingRecipient = {type: "direct", user_ids: [8]};
    const topic: TypingRecipient = {type: "stream", stream_id: 9, topic: "Lunch"};

    it("starts at once, repeats start while typing, and stops when idle", () => {
        const {update, advance, notifications} = setup();
        update(dm);
        expect(notifications).toEqual([[dm, "start"]]);
        for (let i = 0; i < 4; i += 1) {
            advance(3000);
            update(dm);
        }
        // 12 seconds in, past the 10 second wait.
        expect(notifications).toEqual([
            [dm, "start"],
            [dm, "start"],
        ]);
        advance(4999);
        expect(notifications).toHaveLength(2);
        advance(1);
        expect(notifications).toEqual([
            [dm, "start"],
            [dm, "start"],
            [dm, "stop"],
        ]);
    });

    it("stops for the old recipient when the recipient changes", () => {
        const {update, notifications} = setup();
        update(topic);
        update({...topic, topic: "lunch"});
        expect(notifications).toEqual([[topic, "start"]]);
        update(dm);
        update({type: "direct", user_ids: [8, 9]});
        expect(notifications).toEqual([
            [topic, "start"],
            [topic, "stop"],
            [dm, "start"],
            [dm, "stop"],
            [{type: "direct", user_ids: [8, 9]}, "start"],
        ]);
    });

    it("stops when there is no recipient, once", () => {
        const {update, advance, notifications} = setup();
        update(undefined);
        update(dm);
        update(undefined);
        update(undefined);
        advance(10_000);
        expect(notifications).toEqual([
            [dm, "start"],
            [dm, "stop"],
        ]);
    });
});
