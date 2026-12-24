import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {TypingEditMessageEvent, TypingEvent} from "../../src/api/server_events.ts";
import {server_event_schema} from "../../src/api/server_events.ts";
import {apply_events} from "../../src/state/events.ts";
import type {AppState} from "../../src/state/types.ts";
import {create_typing_expiry, get_users_typing_for_narrow} from "../../src/state/typing.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";

const hamlet = {user_id: 8, email: "hamlet@zulip.com"};
const iago = {user_id: 11, email: "iago@zulip.com"};
const othello = {user_id: 12, email: "othello@zulip.com"};
const cordelia = {user_id: 13, email: "cordelia@zulip.com"};

function typing_event(fields: Record<string, unknown>): TypingEvent {
    const event = server_event_schema.parse({
        id: 0,
        type: "typing",
        message_type: "stream",
        stream_id: 9,
        topic: "lunch",
        ...fields,
    });
    if (event.type !== "typing") {
        throw new Error("Expected a typing event");
    }
    return event;
}

function edit_typing_event(fields: Record<string, unknown>): TypingEditMessageEvent {
    const event = server_event_schema.parse({
        id: 0,
        type: "typing_edit_message",
        message_id: 31,
        recipient: {type: "direct", user_ids: [8, 11]},
        ...fields,
    });
    if (event.type !== "typing_edit_message") {
        throw new Error("Expected a message edit typing event");
    }
    return event;
}

describe("get_users_typing_for_narrow", () => {
    function state_with(typing_user_ids: AppState["typing_user_ids"]): AppState {
        return make_app_state({
            users: {
                ...make_app_state().users,
                13: make_user({user_id: 13, full_name: "Cordelia, Lear's daughter"}),
            },
            typing_user_ids,
        });
    }

    it("lists the typists of a topic, whatever the topic's case", () => {
        const state = state_with({"topic:9:lunch": [8, 12]});
        expect(
            get_users_typing_for_narrow(state, {kind: "topic", channel_id: 9, topic: "Lunch"}),
        ).toEqual([8, 12]);
        expect(
            get_users_typing_for_narrow(state, {kind: "topic", channel_id: 9, topic: "dinner"}),
        ).toEqual([]);
        expect(
            get_users_typing_for_narrow(state, {kind: "topic", channel_id: 10, topic: "lunch"}),
        ).toEqual([]);
    });

    it("lists the typists of a direct message conversation", () => {
        const state = state_with({"dm:8,12": [8, 12], "dm:12": [12]});
        expect(get_users_typing_for_narrow(state, {kind: "dm", user_ids: [8, 12]})).toEqual([
            8, 12,
        ]);
        expect(get_users_typing_for_narrow(state, {kind: "dm", user_ids: [12]})).toEqual([12]);
        expect(get_users_typing_for_narrow(state, {kind: "dm", user_ids: [8]})).toEqual([]);
        expect(get_users_typing_for_narrow(state, {kind: "dm", user_ids: [11]})).toEqual([]);
    });

    it("lists the typists of a search in a conversation, and of all direct messages", () => {
        const state = state_with({"dm:8,12": [8, 12], "dm:12": [12], "topic:9:lunch": [13]});
        expect(
            get_users_typing_for_narrow(state, {
                kind: "filter",
                terms: [
                    {operator: "dm", operand: [12], negated: false},
                    {operator: "search", operand: "soup", negated: false},
                ],
            }),
        ).toEqual([12]);
        expect(
            get_users_typing_for_narrow(state, {
                kind: "filter",
                terms: [{operator: "is", operand: "dm", negated: false}],
            }),
        ).toEqual([8, 12]);
        expect(
            get_users_typing_for_narrow(state, {
                kind: "filter",
                terms: [{operator: "is", operand: "dm", negated: true}],
            }),
        ).toEqual([]);
    });

    it("lists nobody in a channel or the combined feed, as the web app", () => {
        const state = state_with({"topic:9:lunch": [8]});
        expect(get_users_typing_for_narrow(state, {kind: "channel", channel_id: 9})).toEqual([]);
        expect(get_users_typing_for_narrow(state, {kind: "combined_feed"})).toEqual([]);
    });

    it("leaves out muted users and users the client does not know", () => {
        const state = state_with({"topic:9:lunch": [8, 12, 13, 99]});
        state.muted_users = {12: 1_764_000_000};
        expect(
            get_users_typing_for_narrow(state, {kind: "topic", channel_id: 9, topic: "lunch"}),
        ).toEqual([8, 13]);
    });
});

describe("create_typing_expiry", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    // Applies events as the session does: to the state, then to the
    // expiry timers.
    function setup(): {
        state: AppState;
        receive: (...events: (TypingEvent | TypingEditMessageEvent)[]) => void;
    } {
        const state = make_app_state();
        const expiry = create_typing_expiry({
            state,
            update(change) {
                change(state);
            },
        });
        return {
            state,
            receive(...events) {
                apply_events(state, events);
                expiry.note_events(events);
            },
        };
    }

    it("removes a typist when no start comes for the expiry period", () => {
        const {state, receive} = setup();
        receive(typing_event({op: "start", sender: hamlet}));
        vi.advanceTimersByTime(14_999);
        expect(state.typing_user_ids).toEqual({"topic:9:lunch": [8]});
        vi.advanceTimersByTime(1);
        expect(state.typing_user_ids).toEqual({});
    });

    it("restarts a typist's timer on each start, and only theirs", () => {
        const {state, receive} = setup();
        receive(typing_event({op: "start", sender: hamlet}));
        vi.advanceTimersByTime(10_000);
        receive(
            typing_event({op: "start", sender: hamlet}),
            typing_event({op: "start", sender: othello}),
        );
        vi.advanceTimersByTime(10_000);
        expect(state.typing_user_ids).toEqual({"topic:9:lunch": [8, 12]});
        receive(typing_event({op: "start", sender: othello}));
        vi.advanceTimersByTime(5000);
        expect(state.typing_user_ids).toEqual({"topic:9:lunch": [12]});
        vi.advanceTimersByTime(10_000);
        expect(state.typing_user_ids).toEqual({});
    });

    it("cancels the timer on stop, so a later start gets a full period", () => {
        const {state, receive} = setup();
        receive(typing_event({op: "start", sender: hamlet}));
        vi.advanceTimersByTime(10_000);
        receive(typing_event({op: "stop", sender: hamlet}));
        expect(state.typing_user_ids).toEqual({});
        receive(typing_event({op: "start", sender: hamlet}));
        vi.advanceTimersByTime(10_000);
        expect(state.typing_user_ids).toEqual({"topic:9:lunch": [8]});
        expect(vi.getTimerCount()).toBe(1);
    });

    it("keeps separate timers for each conversation", () => {
        const {state, receive} = setup();
        const direct = {message_type: "direct", recipients: [hamlet, iago]};
        receive(typing_event({op: "start", sender: hamlet}));
        vi.advanceTimersByTime(10_000);
        receive(typing_event({...direct, op: "start", sender: hamlet}));
        vi.advanceTimersByTime(5000);
        expect(state.typing_user_ids).toEqual({"dm:8": [8]});
    });

    it("removes a message's editor when no start comes for the expiry period", () => {
        const {state, receive} = setup();
        receive(
            edit_typing_event({op: "start", sender_id: 8}),
            typing_event({op: "start", sender: hamlet}),
        );
        vi.advanceTimersByTime(10_000);
        receive(edit_typing_event({op: "start", sender_id: 8}));
        vi.advanceTimersByTime(5000);
        expect(state.typing_user_ids).toEqual({"edit:31": [8]});
        vi.advanceTimersByTime(10_000);
        expect(state.typing_user_ids).toEqual({});
        receive(edit_typing_event({op: "start", sender_id: 11}));
        expect(vi.getTimerCount()).toBe(0);
    });

    it("sets no timer for the current user's own typing", () => {
        const {receive} = setup();
        receive(typing_event({op: "start", sender: iago}));
        expect(vi.getTimerCount()).toBe(0);
    });

    it("cancels every timer when stopped", () => {
        const state = make_app_state();
        const update = vi.fn<(change: (draft: AppState) => void) => void>();
        const expiry = create_typing_expiry({state, update});
        expiry.note_events([
            typing_event({op: "start", sender: hamlet}),
            typing_event({op: "start", sender: cordelia}),
        ]);
        expect(vi.getTimerCount()).toBe(2);
        expiry.stop();
        vi.advanceTimersByTime(20_000);
        expect(update).not.toHaveBeenCalled();
    });
});
