import {describe, expect, it} from "vitest";

import {echo_delete} from "../../src/state/delete_echo.ts";
import {narrow_key} from "../../src/state/narrow_key.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_narrow_messages} from "../fixtures/feed_state.ts";

const topic_key = narrow_key({kind: "topic", channel_id: 9, topic: "lunch"});

function make_state(): AppState {
    return make_app_state({
        messages: {
            1: make_channel_message({id: 1}),
            2: make_channel_message({id: 2, is_read: false, is_starred: true, is_mentioned: true}),
            3: make_channel_message({id: 3}),
            4: make_direct_message({id: 4, recipient_ids: [8, 11]}),
        },
        narrows: {[topic_key]: make_narrow_messages({message_ids: [1, 2, 3]})},
        starred_message_ids: {2: true},
        starred_message_count: 1,
        unread_message_ids: {2: true},
        unread_channel_messages: {2: {stream_id: 9, topic: "lunch"}},
        unread_mention_ids: {2: true},
        unread_mention_count: 1,
        recent_dm_conversations: {"8": 4},
    });
}

describe("echo_delete", () => {
    it("takes the message away at once, and undo puts all of it back", () => {
        const state = make_state();
        const {undo, emptied_dm_conversation} = echo_delete(state, 2)!;
        expect(emptied_dm_conversation).toBeUndefined();
        expect(state.messages[2]).toBeUndefined();
        expect(state.narrows[topic_key]!.message_ids).toEqual([1, 3]);
        expect(state.starred_message_count).toBe(0);
        expect(state.unread_message_ids[2]).toBeUndefined();
        expect(state.unread_mention_count).toBe(0);
        undo(state);
        expect(state).toEqual(make_state());
    });

    it("leaves feeds that closed meanwhile alone", () => {
        const state = make_state();
        const {undo} = echo_delete(state, 1)!;
        state.narrows = {};
        undo(state);
        expect(state.messages[1]).toBeDefined();
        expect(state.narrows).toEqual({});
    });

    it("tells of a direct message conversation without other messages", () => {
        const state = make_state();
        const {undo, emptied_dm_conversation} = echo_delete(state, 4)!;
        expect(emptied_dm_conversation).toBe("8");
        undo(state);
        expect(state.recent_dm_conversations).toEqual({"8": 4});
    });

    it("does nothing for a message that is gone already", () => {
        const state = make_state();
        expect(echo_delete(state, 99)).toBeUndefined();
        expect(state).toEqual(make_state());
    });
});
