import {describe, expect, it} from "vitest";

import {
    format_send_at_time,
    format_send_later_time,
    get_filtered_send_opts,
    scheduled_message_compose_options,
    scheduled_message_narrow,
    scheduled_messages_for_narrow,
    sorted_scheduled_messages,
} from "../../src/scheduled_messages/scheduled_messages_data.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_scheduled_message} from "../fixtures/example_message.ts";

// Local times, as the options are.
function seconds(year: number, month: number, day: number, hour: number): number {
    return new Date(year, month - 1, day, hour).getTime() / 1000;
}

function options_at(date: Date): [string, string][] {
    return get_filtered_send_opts(date, false).map((option) => [option.name, option.when]);
}

describe("get_filtered_send_opts", () => {
    // December 1, 2026 is a Tuesday.
    it("offers what is left of today, tomorrow and Monday", () => {
        expect(options_at(new Date(2026, 11, 1, 8, 54))).toEqual([
            ["This morning", "Today, 9:00 AM"],
            ["This afternoon", "Today, 4:00 PM"],
            ["Tomorrow morning", "Wednesday, 9:00 AM"],
            ["Monday morning", "December 7, 9:00 AM"],
        ]);
        // Less than five minutes ahead is too near.
        expect(options_at(new Date(2026, 11, 1, 8, 55))).toEqual([
            ["This afternoon", "Today, 4:00 PM"],
            ["Tomorrow morning", "Wednesday, 9:00 AM"],
            ["Monday morning", "December 7, 9:00 AM"],
        ]);
    });

    it("offers tomorrow afternoon once this afternoon is too near", () => {
        expect(options_at(new Date(2026, 11, 1, 15, 55))).toEqual([
            ["Tomorrow morning", "Wednesday, 9:00 AM"],
            ["Tomorrow afternoon", "Wednesday, 4:00 PM"],
            ["Monday morning", "December 7, 9:00 AM"],
        ]);
    });

    it("offers the next Monday, or tomorrow afternoon if that is tomorrow", () => {
        const monday_from = (day: number): string | undefined =>
            get_filtered_send_opts(new Date(2026, 11, day, 10), false).find(
                (option) => option.key === "monday_nine_am",
            )?.when;
        // From a Friday to the next Monday.
        expect([4, 5, 6, 7].map((day) => monday_from(day))).toEqual([
            "December 7, 9:00 AM",
            "December 7, 9:00 AM",
            undefined,
            "December 14, 9:00 AM",
        ]);
        expect(options_at(new Date(2026, 11, 6, 10))).toEqual([
            ["This afternoon", "Today, 4:00 PM"],
            ["Tomorrow morning", "Monday, 9:00 AM"],
            ["Tomorrow afternoon", "Monday, 4:00 PM"],
        ]);
    });

    it("gives the times in the user's format and since the epoch", () => {
        const options = get_filtered_send_opts(new Date(2026, 11, 1, 8), true);
        expect(options.map((option) => [option.when, option.timestamp])).toEqual([
            ["Today, 09:00", seconds(2026, 12, 1, 9)],
            ["Today, 16:00", seconds(2026, 12, 1, 16)],
            ["Wednesday, 09:00", seconds(2026, 12, 2, 9)],
            ["December 7, 09:00", seconds(2026, 12, 7, 9)],
        ]);
    });
});

describe("format_send_later_time", () => {
    it("names the day as briefly as is clear", () => {
        // A Tuesday.
        const now = new Date(2026, 11, 1, 23, 30);
        const format = (...date: [number, number, number]): string =>
            format_send_later_time(new Date(...date, 14, 30), now, false);
        expect(format(2026, 11, 1)).toBe("today, 2:30 PM");
        expect(format(2026, 11, 2)).toBe("tomorrow, 2:30 PM");
        expect(format(2026, 11, 3)).toBe("Thursday, 2:30 PM");
        expect(format(2026, 11, 7)).toBe("Monday, 2:30 PM");
        // Not Tuesday, which could be today.
        expect(format(2026, 11, 8)).toBe("Dec 8, 2:30 PM");
        expect(format(2027, 10, 30)).toBe("Nov 30, 2:30 PM");
        expect(format(2027, 11, 1)).toBe("Dec 1, 2027, 2:30 PM");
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
        expect(scheduled_message_narrow(channel_message)).toEqual({
            kind: "topic",
            channel_id: 9,
            topic: "lunch",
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
