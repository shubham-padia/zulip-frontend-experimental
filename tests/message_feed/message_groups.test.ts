import {describe, expect, it} from "vitest";

import {group_messages, same_recipient} from "../../src/message_feed/message_groups.ts";
import type {Message} from "../../src/state/types.ts";
import {make_channel_message, make_direct_message} from "../fixtures/app_state.ts";

// Seconds since the epoch for a local time, so tests pass in any
// time zone.
function at(year: number, month: number, day: number, hour = 12): number {
    return new Date(year, month - 1, day, hour).getTime() / 1000;
}

function by_id(messages: Message[]): Record<number, Message> {
    return Object.fromEntries(messages.map((message) => [message.id, message]));
}

function group(messages: Message[]): ReturnType<typeof group_messages> {
    return group_messages(
        messages.map((message) => message.id),
        by_id(messages),
    );
}

describe("same_recipient", () => {
    it("compares channel and topic, ignoring topic case", () => {
        const a = make_channel_message({id: 1, stream_id: 9, topic: "Lunch"});
        expect(same_recipient(a, make_channel_message({id: 2, stream_id: 9, topic: "lunch"}))).toBe(
            true,
        );
        expect(same_recipient(a, make_channel_message({id: 3, stream_id: 9, topic: "tea"}))).toBe(
            false,
        );
        expect(
            same_recipient(a, make_channel_message({id: 4, stream_id: 10, topic: "Lunch"})),
        ).toBe(false);
    });

    it("compares direct message participants", () => {
        const a = make_direct_message({id: 1, recipient_ids: [8, 11]});
        expect(same_recipient(a, make_direct_message({id: 2, recipient_ids: [8, 11]}))).toBe(true);
        expect(same_recipient(a, make_direct_message({id: 3, recipient_ids: [8, 11, 12]}))).toBe(
            false,
        );
    });

    it("never matches a channel message with a direct message", () => {
        const channel_message = make_channel_message({id: 1});
        const direct_message = make_direct_message({id: 2});
        expect(same_recipient(channel_message, direct_message)).toBe(false);
        expect(same_recipient(direct_message, channel_message)).toBe(false);
    });
});

describe("group_messages", () => {
    it("returns no blocks for no messages", () => {
        expect(group_messages([], {})).toEqual([]);
    });

    it("joins consecutive messages to one conversation into a block", () => {
        const day = at(2026, 11, 30);
        const blocks = group([
            make_channel_message({id: 1, topic: "lunch", timestamp: day}),
            make_channel_message({id: 2, topic: "Lunch", timestamp: day + 60}),
            make_channel_message({id: 3, topic: "tea", timestamp: day + 120}),
            make_direct_message({id: 4, timestamp: day + 180}),
            make_direct_message({id: 5, timestamp: day + 240}),
            make_channel_message({id: 6, topic: "lunch", timestamp: day + 300}),
        ]);
        expect(blocks.map((block) => block.key)).toEqual([1, 3, 4, 6]);
        expect(blocks.map((block) => block.sender_runs.flatMap((run) => run.message_ids))).toEqual([
            [1, 2],
            [3],
            [4, 5],
            [6],
        ]);
    });

    it("starts a sender run for a new sender or a new day", () => {
        const day = at(2026, 11, 29, 23);
        const blocks = group([
            make_channel_message({id: 1, sender_id: 8, timestamp: day}),
            make_channel_message({id: 2, sender_id: 8, timestamp: day + 60}),
            make_channel_message({id: 3, sender_id: 12, timestamp: day + 120}),
            make_channel_message({id: 4, sender_id: 12, timestamp: day + 2 * 60 * 60}),
            make_channel_message({id: 5, sender_id: 8, timestamp: day + 3 * 60 * 60}),
        ]);
        expect(blocks).toHaveLength(1);
        expect(blocks[0]!.sender_runs).toEqual([
            {sender_id: 8, message_ids: [1, 2]},
            {sender_id: 12, message_ids: [3]},
            {sender_id: 12, message_ids: [4]},
            {sender_id: 8, message_ids: [5]},
        ]);
    });

    it("repeats the sender at the start of each block", () => {
        const day = at(2026, 11, 30);
        const blocks = group([
            make_channel_message({id: 1, topic: "a", timestamp: day}),
            make_channel_message({id: 2, topic: "b", timestamp: day}),
        ]);
        expect(blocks.map((block) => block.sender_runs)).toEqual([
            [{sender_id: 8, message_ids: [1]}],
            [{sender_id: 8, message_ids: [2]}],
        ]);
    });

    it("marks blocks that start on the same day or in a new year", () => {
        const blocks = group([
            make_channel_message({id: 1, topic: "a", timestamp: at(2025, 12, 31)}),
            make_channel_message({id: 2, topic: "b", timestamp: at(2025, 12, 31, 13)}),
            make_channel_message({id: 3, topic: "c", timestamp: at(2026, 1, 1)}),
            make_channel_message({id: 4, topic: "d", timestamp: at(2026, 1, 2)}),
        ]);
        expect(
            blocks.map(({date_unchanged, year_changed}) => ({date_unchanged, year_changed})),
        ).toEqual([
            {date_unchanged: false, year_changed: false},
            {date_unchanged: true, year_changed: false},
            {date_unchanged: false, year_changed: true},
            {date_unchanged: false, year_changed: false},
        ]);
    });

    it("skips message ids it has no message for", () => {
        const messages = [make_channel_message({id: 1}), make_channel_message({id: 3})];
        expect(group_messages([1, 2, 3], by_id(messages))).toEqual([
            {
                key: 1,
                sender_runs: [{sender_id: 8, message_ids: [1, 3]}],
                date_unchanged: false,
                year_changed: false,
            },
        ]);
    });
});
