import {describe, expect, it} from "vitest";

import type {ServerEvent, UpdateMessageEvent} from "../../src/api/server_events.ts";
import {moves_of, notify_messages_moved, on_messages_moved} from "../../src/state/message_moves.ts";
import type {MessagesMoved} from "../../src/state/message_moves.ts";

function update_message(fields: Partial<UpdateMessageEvent>): UpdateMessageEvent {
    return {
        id: 1,
        type: "update_message",
        message_id: 30,
        message_ids: [30, 31],
        flags: [],
        edit_timestamp: 1_764_500_000,
        rendering_only: false,
        ...fields,
    };
}

describe("moves_of", () => {
    it("reads moves of topic and channel, and leaves out edits", () => {
        const heartbeat: ServerEvent = {id: 2, type: "heartbeat"};
        const events: ServerEvent[] = [
            update_message({
                stream_id: 9,
                orig_subject: "lunch",
                subject: "dinner",
                propagate_mode: "change_later",
                user_id: 8,
            }),
            update_message({stream_id: 9, orig_subject: "lunch", new_stream_id: 10}),
            update_message({rendered_content: "<p>Edited</p>", stream_id: 9}),
            heartbeat,
        ];
        expect(moves_of(events)).toEqual([
            {
                message_ids: [30, 31],
                from: {stream_id: 9, topic: "lunch"},
                to: {stream_id: 9, topic: "dinner"},
                propagate_mode: "change_later",
                user_id: 8,
            },
            {
                message_ids: [30, 31],
                from: {stream_id: 9, topic: "lunch"},
                to: {stream_id: 10, topic: "lunch"},
                propagate_mode: "change_one",
            },
        ]);
    });
});

describe("on_messages_moved", () => {
    it("tells listeners of each move until they stop listening", () => {
        const seen: MessagesMoved[] = [];
        const stop = on_messages_moved((move) => {
            seen.push(move);
        });
        const move: MessagesMoved = {
            message_ids: [30],
            from: {stream_id: 9, topic: "lunch"},
            to: {stream_id: 9, topic: "dinner"},
            propagate_mode: "change_all",
        };
        notify_messages_moved([move, move]);
        stop();
        notify_messages_moved([move]);
        expect(seen).toEqual([move, move]);
    });
});
