import {describe, expect, it} from "vitest";

import {
    format_send_at_time,
    scheduled_message_compose_options,
    scheduled_message_narrow,
    scheduled_message_recipient,
    scheduled_messages_for_narrow,
    send_later_options,
    sorted_scheduled_messages,
} from "../../src/scheduled_messages/scheduled_messages_data.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_scheduled_message} from "../fixtures/example_message.ts";

// Local times, as the options are.
function seconds(year: number, month: number, day: number, hour: number): number {
    return new Date(year, month - 1, day, hour).getTime() / 1000;
}

function options_at(date: Date): [string, string, number][][] {
    return send_later_options(date, false).map((group) =>
        group.map((option) => [option.key, option.text, option.timestamp]),
    );
}

describe("send_later_options", () => {
    // December 1, 2026 is a Tuesday.
    it("offers both of today's times early in the day", () => {
        expect(options_at(new Date(2026, 11, 1, 8, 54))).toEqual([
            [
                ["today_nine_am", "Today at 9:00 AM", seconds(2026, 12, 1, 9)],
                ["today_four_pm", "Today at 4:00 PM", seconds(2026, 12, 1, 16)],
            ],
            [
                ["tomorrow_nine_am", "Tomorrow at 9:00 AM", seconds(2026, 12, 2, 9)],
                ["tomorrow_four_pm", "Tomorrow at 4:00 PM", seconds(2026, 12, 2, 16)],
            ],
        ]);
    });

    it("drops today's times less than five minutes ahead", () => {
        expect(options_at(new Date(2026, 11, 1, 8, 55))[0]?.map(([key]) => key)).toEqual([
            "today_four_pm",
        ]);
        expect(options_at(new Date(2026, 11, 1, 15, 55))[0]?.map(([key]) => key)).toEqual([
            "tomorrow_nine_am",
            "tomorrow_four_pm",
        ]);
    });

    it("offers next Monday on Fridays and Saturdays", () => {
        // December 4, 2026 is a Friday.
        expect(options_at(new Date(2026, 11, 4, 18)).at(-1)).toEqual([
            ["monday_nine_am", "Monday at 9:00 AM", seconds(2026, 12, 7, 9)],
        ]);
        expect(options_at(new Date(2026, 11, 5, 18)).at(-1)).toEqual([
            ["monday_nine_am", "Monday at 9:00 AM", seconds(2026, 12, 7, 9)],
        ]);
        expect(options_at(new Date(2026, 11, 6, 18))).toHaveLength(1);
    });

    it("shows times in the user's format", () => {
        const [, tomorrow] = send_later_options(new Date(2026, 11, 1, 8), true);
        expect(tomorrow?.map((option) => option.text)).toEqual([
            "Tomorrow at 09:00",
            "Tomorrow at 16:00",
        ]);
    });
});

describe("format_send_at_time", () => {
    it("names the date and time", () => {
        expect(format_send_at_time(seconds(2026, 12, 2, 16), false)).toBe("Dec 2, 2026 at 4:00 PM");
        expect(format_send_at_time(seconds(2026, 12, 2, 16), true)).toBe("Dec 2, 2026 at 16:00");
    });
});

describe("scheduled messages of a conversation", () => {
    const state = make_app_state({
        scheduled_messages: {
            70: make_scheduled_message({
                scheduled_message_id: 70,
                scheduled_delivery_timestamp: 300,
            }),
            71: make_scheduled_message({
                scheduled_message_id: 71,
                topic: "Lunch",
                scheduled_delivery_timestamp: 100,
                failed: true,
            }),
            72: make_scheduled_message({
                scheduled_message_id: 72,
                type: "private",
                user_ids: [8, 12],
                scheduled_delivery_timestamp: 100,
            }),
            73: make_scheduled_message({scheduled_message_id: 73, topic: "dinner"}),
        },
    });
    const ids = (messages: {scheduled_message_id: number}[]): number[] =>
        messages.map((message) => message.scheduled_message_id);

    it("sorts by delivery time", () => {
        expect(ids(sorted_scheduled_messages(state))).toEqual([71, 72, 70, 73]);
    });

    it("finds a topic's and a direct message conversation's messages", () => {
        expect(
            ids(
                scheduled_messages_for_narrow(state, {
                    kind: "topic",
                    channel_id: 9,
                    topic: "LUNCH",
                }),
            ),
        ).toEqual([71, 70]);
        expect(ids(scheduled_messages_for_narrow(state, {kind: "dm", user_ids: [8, 12]}))).toEqual([
            72,
        ]);
        expect(scheduled_messages_for_narrow(state, {kind: "dm", user_ids: [8]})).toEqual([]);
        expect(scheduled_messages_for_narrow(state, {kind: "channel", channel_id: 9})).toEqual([]);
        expect(scheduled_messages_for_narrow(state, {kind: "combined_feed"})).toEqual([]);
    });

    it("names a scheduled message's conversation", () => {
        const channel_message = state.scheduled_messages[70]!;
        const direct_message = state.scheduled_messages[72]!;
        expect(scheduled_message_recipient(channel_message)).toEqual({
            kind: "channel",
            channel_id: 9,
            topic: "lunch",
        });
        expect(scheduled_message_narrow(channel_message)).toEqual({
            kind: "topic",
            channel_id: 9,
            topic: "lunch",
        });
        expect(scheduled_message_recipient(direct_message)).toEqual({
            kind: "dm",
            user_ids: [8, 12],
        });
        expect(scheduled_message_narrow(direct_message)).toEqual({kind: "dm", user_ids: [8, 12]});
    });

    it("opens the compose box to a scheduled message", () => {
        const channel_message = state.scheduled_messages[70]!;
        expect(scheduled_message_compose_options(channel_message, state)).toEqual({
            message_type: "channel",
            trigger: "scheduled_message",
            channel_id: 9,
            topic: "lunch",
            content: channel_message.content,
        });
        // As the web app, without the people the user cannot access.
        const direct_message = make_scheduled_message({
            scheduled_message_id: 73,
            type: "private",
            user_ids: [8, 404],
            content: "Psst",
        });
        expect(
            scheduled_message_compose_options(direct_message, {users: {8: state.users[8]!}}),
        ).toEqual({
            message_type: "dm",
            trigger: "scheduled_message",
            user_ids: [8],
            content: "Psst",
            keep_composebox_empty: true,
        });
    });
});
