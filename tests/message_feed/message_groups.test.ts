import {describe, expect, it} from "vitest";

import {group_messages, same_recipient} from "../../src/message_feed/message_groups.ts";
import type {Message} from "../../src/state/types.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";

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
    it("notes where the user subscribed or unsubscribed", () => {
        const messages = [
            make_channel_message({id: 1}),
            make_channel_message({id: 2, is_historical: true}),
            // Moved here from another channel, so it does not tell.
            make_channel_message({id: 3, is_historical: undefined}),
            make_channel_message({id: 4, is_historical: true}),
            make_channel_message({id: 5, topic: "tea"}),
        ];
        const ids = messages.map((message) => message.id);
        const blocks = group_messages(ids, by_id(messages), true);
        expect(
            blocks.map((block) => ({
                change: block.subscription_change,
                runs: block.sender_runs.map((run) => ({
                    ids: run.message_ids,
                    change: run.subscription_change,
                    continued: run.continued,
                })),
            })),
        ).toEqual([
            {
                change: undefined,
                runs: [
                    {ids: [1], change: undefined, continued: false},
                    {ids: [2, 3, 4], change: "unsubscribed", continued: true},
                ],
            },
            {change: "subscribed", runs: [{ids: [5], change: undefined, continued: false}]},
        ]);
        // Not where the messages are of several channels.
        const mixed = group_messages(ids, by_id(messages));
        expect(mixed.every((block) => block.subscription_change === undefined)).toBe(true);
        expect(mixed[0]!.sender_runs).toHaveLength(1);
    });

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
        expect(
            blocks[0]!.sender_runs.map(({sender_id, message_ids}) => ({sender_id, message_ids})),
        ).toEqual([
            {sender_id: 8, message_ids: [1, 2]},
            {sender_id: 12, message_ids: [3]},
            {sender_id: 12, message_ids: [4]},
            {sender_id: 8, message_ids: [5]},
        ]);
    });

    it("gives each /me message its own sender run", () => {
        const day = at(2026, 11, 30);
        const blocks = group([
            make_channel_message({id: 1, timestamp: day}),
            make_channel_message({id: 2, timestamp: day, is_me_message: true}),
            make_channel_message({id: 3, timestamp: day}),
            make_channel_message({id: 4, timestamp: day}),
        ]);
        expect(blocks[0]!.sender_runs.map((run) => run.message_ids)).toEqual([[1], [2], [3, 4]]);
    });

    it("repeats the sender at the start of each block", () => {
        const day = at(2026, 11, 30);
        const blocks = group([
            make_channel_message({id: 1, topic: "a", timestamp: day}),
            make_channel_message({id: 2, topic: "b", timestamp: day}),
        ]);
        expect(blocks.map((block) => block.sender_runs)).toEqual([
            [
                {
                    sender_id: 8,
                    message_ids: [1],
                    continued: false,
                    date_divider: true,
                    year_changed: false,
                    starts_new_messages: false,
                },
            ],
            [
                {
                    sender_id: 8,
                    message_ids: [2],
                    continued: false,
                    date_divider: false,
                    year_changed: false,
                    starts_new_messages: false,
                },
            ],
        ]);
    });

    it("puts a date divider where the feed or a day starts", () => {
        const blocks = group([
            make_channel_message({id: 1, timestamp: at(2025, 12, 31, 23)}),
            make_channel_message({id: 2, sender_id: 12, timestamp: at(2025, 12, 31, 23)}),
            make_channel_message({id: 3, sender_id: 12, timestamp: at(2026, 1, 1, 1)}),
            make_channel_message({id: 4, sender_id: 12, timestamp: at(2026, 1, 2)}),
            make_channel_message({id: 5, topic: "tea", timestamp: at(2026, 1, 3)}),
        ]);
        expect(
            blocks.map((block) =>
                block.sender_runs.map(({message_ids, date_divider, year_changed}) => ({
                    message_ids,
                    date_divider,
                    year_changed,
                })),
            ),
        ).toEqual([
            [
                {message_ids: [1], date_divider: true, year_changed: false},
                {message_ids: [2], date_divider: false, year_changed: false},
                {message_ids: [3], date_divider: true, year_changed: true},
                {message_ids: [4], date_divider: true, year_changed: false},
            ],
            [{message_ids: [5], date_divider: true, year_changed: false}],
        ]);
    });

    it("marks blocks that start in a new year", () => {
        const blocks = group([
            make_channel_message({id: 1, topic: "a", timestamp: at(2025, 12, 31)}),
            make_channel_message({id: 2, topic: "b", timestamp: at(2025, 12, 31, 13)}),
            make_channel_message({id: 3, topic: "c", timestamp: at(2026, 1, 1)}),
            make_channel_message({id: 4, topic: "d", timestamp: at(2026, 1, 2)}),
        ]);
        expect(blocks.map(({year_changed}) => year_changed)).toEqual([false, false, true, false]);
    });

    it("starts a run, with its sender, at the first new message", () => {
        const day = at(2026, 11, 30);
        const messages = [1, 2, 4, 5].map((id) => make_channel_message({id, timestamp: day}));
        const runs = (new_from_id: number): (number[] | boolean)[][] =>
            group_messages([1, 2, 4, 5], by_id(messages), false, new_from_id).flatMap((block) =>
                block.sender_runs.map((run) => [run.message_ids, run.starts_new_messages]),
            );
        expect(runs(4)).toEqual([
            [[1, 2], false],
            [[4, 5], true],
        ]);
        // The message is gone, so the next one is the first new one.
        expect(runs(3)).toEqual(runs(4));
        expect(runs(1)).toEqual([[[1, 2, 4, 5], true]]);
    });

    it("keeps messages apart where some between them may be missing", () => {
        const messages = [1, 2, 8].map((id) => make_channel_message({id}));
        const blocks = group_messages([1, 2, 8], by_id(messages), false, undefined, false);
        expect(
            blocks.map(({header_message_id, continued, sender_runs}) => [
                header_message_id,
                continued,
                sender_runs.map((run) => [run.message_ids, run.continued]),
            ]),
        ).toEqual([1, 2, 8].map((id) => [id, false, [[[id], false]]]));
    });

    it("skips message ids it has no message for", () => {
        const messages = [make_channel_message({id: 1}), make_channel_message({id: 3})];
        expect(group_messages([1, 2, 3], by_id(messages))).toEqual([
            {
                key: 1,
                header_message_id: 1,
                continued: false,
                continues: false,
                sender_runs: [
                    {
                        sender_id: 8,
                        message_ids: [1, 3],
                        continued: false,
                        date_divider: true,
                        year_changed: false,
                        starts_new_messages: false,
                    },
                ],
                year_changed: false,
            },
        ]);
    });

    function conversation(first_id: number, last_id: number): Message[] {
        const day = at(2026, 11, 30);
        return Array.from({length: last_id - first_id + 1}, (_value, index) =>
            make_channel_message({id: first_id + index, timestamp: day}),
        );
    }

    it("cuts a long conversation into blocks that share its header", () => {
        const blocks = group([
            ...conversation(5, 17),
            make_channel_message({id: 18, topic: "tea", timestamp: at(2026, 11, 30)}),
        ]);
        expect(
            blocks.map(({key, header_message_id, continued, continues}) => ({
                key,
                header_message_id,
                continued,
                continues,
            })),
        ).toEqual([
            {key: 5, header_message_id: 5, continued: false, continues: true},
            {key: 8, header_message_id: 5, continued: true, continues: true},
            {key: 16, header_message_id: 5, continued: true, continues: false},
            {key: 18, header_message_id: 18, continued: false, continues: false},
        ]);
        // The sender shows once, though its run is cut too.
        expect(blocks.flatMap((block) => block.sender_runs.map((run) => run.continued))).toEqual([
            false,
            true,
            true,
            false,
        ]);
    });

    it("shows the date where a cut block starts a new day", () => {
        const blocks = group([
            make_channel_message({id: 7, timestamp: at(2025, 12, 31)}),
            make_channel_message({id: 8, timestamp: at(2026, 1, 1)}),
        ]);
        expect(blocks[1]!.sender_runs).toEqual([
            {
                sender_id: 8,
                message_ids: [8],
                continued: false,
                date_divider: true,
                year_changed: true,
                starts_new_messages: false,
            },
        ]);
    });

    it("keeps the other blocks when older messages load", () => {
        const block_ids = (messages: Message[]): number[][] =>
            group(messages).map((block) => block.sender_runs.flatMap((run) => run.message_ids));
        const before = block_ids(conversation(21, 40));
        const after = block_ids(conversation(3, 40));
        expect(after.slice(-(before.length - 1))).toEqual(before.slice(1));
    });
});
