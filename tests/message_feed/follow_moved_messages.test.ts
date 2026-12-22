import {describe, expect, it} from "vitest";

import {view_after_move} from "../../src/message_feed/follow_moved_messages.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {MessagesMoved} from "../../src/state/message_moves.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_narrow_messages} from "../fixtures/feed_state.ts";

const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "Lunch"};
const dinner: Narrow = {kind: "topic", channel_id: 10, topic: "dinner"};

function move(fields: Partial<MessagesMoved> = {}): MessagesMoved {
    return {
        message_ids: [2, 3],
        from: {stream_id: 9, topic: "lunch"},
        to: {stream_id: 10, topic: "dinner"},
        propagate_mode: "change_later",
        ...fields,
    };
}

function make_state(found = true): ReturnType<typeof make_app_state> {
    const state = make_app_state();
    state.narrows["topic:9:lunch"] = make_narrow_messages({
        message_ids: [1, 2, 3],
        found_oldest: found,
        found_newest: found,
    });
    return state;
}

describe("view_after_move", () => {
    it("follows a split that takes the selected message", () => {
        const state = make_state();
        expect(view_after_move(lunch, state, 2, move())).toEqual({narrow: dinner, replace: false});
        expect(view_after_move(lunch, state, 1, move())).toBeUndefined();
        expect(view_after_move(lunch, state, undefined, move())).toBeUndefined();
    });

    it("replaces the view when no messages stay behind", () => {
        const state = make_state();
        expect(view_after_move(lunch, state, 2, move({propagate_mode: "change_all"}))).toEqual({
            narrow: dinner,
            replace: true,
        });
        const all = move({message_ids: [1, 2, 3]});
        expect(view_after_move(lunch, state, 2, all)?.replace).toBe(true);
        // Unless the view may miss some.
        expect(view_after_move(lunch, make_state(false), 2, all)?.replace).toBe(false);
        expect(view_after_move(lunch, make_app_state(), 2, all)?.replace).toBe(false);
    });

    it("follows with a search in the topic", () => {
        const search_in = (channel_id: number, topic: string): Narrow => ({
            kind: "filter",
            terms: [
                {operator: "channel", operand: channel_id, negated: false},
                {operator: "topic", operand: topic, negated: false},
                {operator: "topic", operand: "breakfast", negated: true},
                {operator: "search", operand: "soup", negated: false},
            ],
        });
        expect(view_after_move(search_in(9, "lunch"), make_state(), 2, move())?.narrow).toEqual(
            search_in(10, "dinner"),
        );
        expect(view_after_move(search_in(9, "plans"), make_state(), 2, move())).toBeUndefined();
    });

    it("stays for a move of one message, and in other views", () => {
        const state = make_state();
        expect(view_after_move(lunch, state, 2, move({propagate_mode: "change_one"}))).toBe(
            undefined,
        );
        expect(view_after_move({kind: "channel", channel_id: 9}, state, 2, move())).toBe(undefined);
        expect(view_after_move({...lunch, channel_id: 10}, state, 2, move())).toBeUndefined();
        expect(view_after_move({...lunch, topic: "other"}, state, 2, move())).toBeUndefined();
    });
});
