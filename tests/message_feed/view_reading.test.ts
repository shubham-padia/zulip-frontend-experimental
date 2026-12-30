import {flush} from "solid-js";
import {describe, expect, it, vi} from "vitest";

import type {ViewReading} from "../../src/message_feed/view_reading.ts";
import {create_view_reading, unread_count_in_view} from "../../src/message_feed/view_reading.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState} from "../../src/state/types.ts";
import {add_unread, unread_entry} from "../../src/state/unread.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_feed_state} from "../fixtures/feed_state.ts";

const starred: Narrow = {kind: "starred"};
const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};

// Unread are 1 and 2 in lunch, 3 in dinner, and 4 from Hamlet. Of
// them, only 2 is starred.
function make_state(options: {found_oldest?: boolean} = {}): AppState {
    const state = make_feed_state(
        starred,
        [make_channel_message({id: 0}), make_channel_message({id: 2})],
        {fields: {found_oldest: options.found_oldest ?? true}, state: make_app_state()},
    );
    add_unread(state, 1, {stream_id: 9, topic: "lunch"});
    add_unread(state, 2, {stream_id: 9, topic: "lunch"});
    add_unread(state, 3, {stream_id: 9, topic: "dinner"});
    add_unread(state, 4, {conversation: "8"});
    return state;
}

const views: [Narrow, number[]][] = [
    [{kind: "combined_feed"}, [1, 2, 3, 4]],
    [{kind: "channel", channel_id: 9}, [1, 2, 3]],
    [{kind: "channel", channel_id: 12}, []],
    [lunch, [1, 2]],
    [{kind: "dm", user_ids: [8]}, [4]],
    [{kind: "dm", user_ids: [12]}, []],
    [starred, [2]],
];

function make_reading(
    state: AppState,
    narrow: Narrow,
    refuse: {mark?: boolean; undo?: boolean} = {},
): {reading: ViewReading; calls: unknown[]} {
    const calls: unknown[] = [];
    const respond = async (name: string, value: unknown, refused = false): Promise<void> => {
        calls.push([name, value]);
        await Promise.resolve();
        if (refused) {
            throw new Error("Refused");
        }
    };
    const reading = create_view_reading({
        state,
        actions: {
            mark_narrow_as_read: async (marked) => respond("mark", marked, refuse.mark),
            undo_mark_as_read: async (messages) => respond("undo", messages, refuse.undo),
        },
        narrow,
        on_mark() {
            calls.push("on_mark");
        },
        on_undo(message_ids) {
            calls.push(["on_undo", message_ids]);
        },
        on_mark_failed() {
            calls.push("on_mark_failed");
        },
        on_undo_failed() {
            calls.push("on_undo_failed");
        },
    });
    return {reading, calls};
}

describe("counting and marking the unread messages of a view", () => {
    it.each(views)("%o", (narrow, unread_ids) => {
        const state = make_state();
        expect(unread_count_in_view(state, narrow)).toBe(unread_ids.length);
        const {reading} = make_reading(state, narrow);
        reading.mark();
        flush();
        expect(reading.marked()?.messages?.map(({id}) => id)).toEqual(unread_ids);
    });

    it("tells nothing about messages that the client does not know", () => {
        const search_state = make_state({found_oldest: false});
        const old_state = {...make_state(), old_unreads_missing: true};
        for (const [state, narrow] of [
            [search_state, starred],
            [old_state, lunch],
        ] as const) {
            expect(unread_count_in_view(state, narrow)).toBeUndefined();
            const {reading} = make_reading(state, narrow);
            reading.mark();
            flush();
            expect(reading.marked()).toMatchObject({messages: undefined});
        }
    });
});

it("makes unread again what it marked, once the server has marked it", async () => {
    const state = make_state();
    const {reading, calls} = make_reading(state, lunch);
    const messages = [1, 2].map((id) => ({id, entry: unread_entry(state, id)}));
    reading.undo();
    expect(calls).toEqual([]);
    reading.mark();
    flush();
    reading.undo();
    // A second click changes nothing, and it stays until it is done.
    reading.undo();
    reading.forget();
    flush();
    expect(reading.marked()).toBeDefined();
    expect(calls).toEqual(["on_mark", ["mark", lunch]]);
    await vi.waitFor(() => {
        expect(reading.marked()).toBeUndefined();
    });
    expect(calls.slice(2)).toEqual([
        ["on_undo", [1, 2]],
        ["undo", messages],
    ]);
});

it("leaves out deleted messages, and follows moved ones", async () => {
    const state = make_state();
    state.messages[1] = make_channel_message({id: 1});
    const {reading, calls} = make_reading(state, {kind: "channel", channel_id: 9});
    reading.mark();
    flush();
    delete state.messages[1];
    // It was never loaded.
    state.topics_of_deleted_messages[3] = {channel_id: 9, topic: "dinner"};
    state.messages[2] = make_channel_message({id: 2, topic: "dinner"});
    reading.undo();
    const place = {stream_id: 9, topic: "dinner"};
    await vi.waitFor(() => {
        expect(calls.at(-1)).toEqual(["undo", [{id: 2, entry: {place, is_mentioned: false}}]]);
    });
});

it("counts the channels the user has left in the combined feed, as it marks them", () => {
    const state = make_state();
    add_unread(state, 5, {stream_id: 77, topic: "lunch"});
    const {reading} = make_reading(state, {kind: "combined_feed"});
    expect(unread_count_in_view(state, {kind: "combined_feed"})).toBe(5);
    reading.mark();
    flush();
    expect(reading.marked()?.messages).toHaveLength(5);
});

it("forgets what it marked", () => {
    const {reading} = make_reading(make_state(), lunch);
    reading.mark();
    flush();
    reading.forget();
    flush();
    expect(reading.marked()).toBeUndefined();
});

it("reports a request that fails", async () => {
    const refused = make_reading(make_state(), lunch, {mark: true});
    refused.reading.mark();
    flush();
    refused.reading.undo();
    await vi.waitFor(() => {
        expect(refused.calls.at(-1)).toBe("on_mark_failed");
    });
    expect(refused.reading.marked()).toBeUndefined();

    const undo_refused = make_reading(make_state(), lunch, {undo: true});
    undo_refused.reading.mark();
    flush();
    undo_refused.reading.undo();
    await vi.waitFor(() => {
        expect(undo_refused.calls.at(-1)).toBe("on_undo_failed");
    });
});
