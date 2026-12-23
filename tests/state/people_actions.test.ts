import {afterEach, describe, expect, it, vi} from "vitest";

import type {DataActions} from "../../src/state/action_types.ts";
import {create_actions} from "../../src/state/actions.ts";
import {apply_events} from "../../src/state/events.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_info} from "../fixtures/example_channel.ts";
import {make_user} from "../fixtures/example_user.ts";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

function setup(
    state: AppState = make_app_state(),
    signal = new AbortController().signal,
): {state: AppState; actions: DataActions} {
    const actions = create_actions({
        account,
        state,
        update(change) {
            change(state);
        },
        signal,
        queue_id: () => "q1",
        restart_events: vi.fn(),
        max_message_id: () => 40,
        on_log_out: vi.fn(),
        on_log_in: vi.fn(),
    });
    return {state, actions};
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("load_user_subscriptions", () => {
    it("fetches a user's channels once, and keeps them from events", async () => {
        const fetch_mock = stub_fetch_sequence([success({subscribed_channel_ids: [9, 10]})]);
        const {state, actions} = setup();
        const loading = actions.load_user_subscriptions(8);
        expect(state.user_subscriptions[8]).toEqual({status: "loading", subscribed: {}});
        // A change during the request wins over its older answer.
        apply_events(state, [
            {id: 1, type: "subscription", op: "peer_remove", stream_ids: [10], user_ids: [8]},
        ]);
        await loading;
        await actions.load_user_subscriptions(8);
        expect(state.user_subscriptions[8]).toEqual({status: "loaded", subscribed: {9: true}});
        apply_events(state, [
            {id: 2, type: "subscription", op: "peer_add", stream_ids: [11], user_ids: [8, 12]},
            {id: 3, type: "subscription", op: "peer_remove", stream_ids: [9], user_ids: [8]},
        ]);
        expect(state.user_subscriptions[8]?.subscribed).toEqual({11: true});
        expect(state.user_subscriptions[12]).toBeUndefined();
        apply_events(state, [{id: 4, type: "stream", op: "delete", stream_ids: [11]}]);
        expect(state.user_subscriptions[8]?.subscribed).toEqual({});
        expect(requests_of(fetch_mock)).toEqual([
            {method: "GET", path: "/users/8/channels", params: {}},
        ]);
    });

    it("asks about each channel on servers before feature level 440", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({is_subscribed: true}),
            success({is_subscribed: false}),
        ]);
        const state = make_app_state({
            unsubscribed_channels: {
                11: make_channel_info({stream_id: 11}),
                12: make_channel_info({stream_id: 12}),
            },
            // Known subscribers need no request.
            channel_subscribers: {12: {status: "loaded", subscribed: {8: true}}},
        });
        state.realm.zulip_feature_level = 439;
        state.channels = {9: state.channels[9]!};
        const {actions} = setup(state);
        await actions.load_user_subscriptions(8);
        expect(state.user_subscriptions[8]).toEqual({
            status: "loaded",
            subscribed: {9: true, 12: true},
        });
        expect(requests_of(fetch_mock).map(({path}) => path)).toEqual([
            "/users/8/subscriptions/9",
            "/users/8/subscriptions/11",
        ]);
    });

    it("tries again after a failure", async () => {
        stub_fetch_sequence([
            [500, {result: "error", msg: "", code: "BAD_REQUEST"}],
            success({subscribed_channel_ids: [9]}),
        ]);
        const {state, actions} = setup();
        await expect(actions.load_user_subscriptions(8)).rejects.toThrow();
        expect(state.user_subscriptions[8]?.status).toBe("failed");
        await actions.load_user_subscriptions(8);
        expect(state.user_subscriptions[8]?.status).toBe("loaded");
    });

    it("drops answers that come after the state was replaced", async () => {
        stub_fetch_sequence([
            success({subscribed_channel_ids: [9]}),
            [500, {result: "error", msg: "", code: "BAD_REQUEST"}],
        ]);
        const {state, actions} = setup();
        const loading = actions.load_user_subscriptions(8);
        state.user_subscriptions = {};
        await loading;
        const failing = actions.load_user_subscriptions(12);
        state.user_subscriptions = {};
        await expect(failing).rejects.toThrow();
        expect(state.user_subscriptions).toEqual({});
    });
});

describe("user management", () => {
    it("makes the requests of the user profile", async () => {
        const fetch_mock = stub_fetch_sequence(Array.from({length: 7}, () => success()));
        const state = make_app_state();
        state.users[30] = make_user({user_id: 30, is_bot: true});
        const {actions} = setup(state);
        await actions.subscribe_user(9, 8);
        await actions.unsubscribe_user(9, 8);
        // Unknown channels need nothing.
        await actions.subscribe_user(99, 8);
        await actions.unsubscribe_user(99, 8);
        await actions.set_user_group_member(30, 8, true);
        await actions.set_user_group_member(30, 8, false);
        await actions.update_user(8, {full_name: "Hamlet", role: 300});
        await actions.update_user(30, {full_name: "Bot"});
        await actions.reactivate_user(8);
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/users/me/subscriptions",
                params: {subscriptions: '[{"name":"Denmark"}]', principals: "[8]"},
            },
            {
                method: "DELETE",
                path: "/users/me/subscriptions",
                params: {subscriptions: '["Denmark"]', principals: "[8]"},
            },
            {method: "POST", path: "/user_groups/30/members", params: {add: "[8]"}},
            {method: "POST", path: "/user_groups/30/members", params: {delete: "[8]"}},
            {method: "PATCH", path: "/users/8", params: {full_name: "Hamlet", role: "300"}},
            {method: "PATCH", path: "/bots/30", params: {full_name: "Bot"}},
            {method: "POST", path: "/users/8/reactivate", params: {}},
        ]);
    });
});

describe("load_user_presence", () => {
    // 2025-11-30 11:00 UTC.
    const now_seconds = 1_764_500_400;

    it("keeps the presence the server has of the user", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({
                server_timestamp: now_seconds,
                presence: {
                    active_timestamp: now_seconds - 600,
                    idle_timestamp: now_seconds - 60,
                    website: {status: "idle", timestamp: now_seconds - 60},
                    aggregated: {status: "idle", timestamp: now_seconds - 60},
                },
            }),
        ]);
        const {state, actions} = setup();
        await actions.load_user_presence(8);
        expect(state.presences[8]).toEqual({
            active_timestamp: now_seconds - 600,
            idle_timestamp: now_seconds - 60,
            server_timestamp: now_seconds,
        });
        expect(requests_of(fetch_mock)).toEqual([
            {method: "GET", path: "/users/8/presence", params: {}},
        ]);
    });

    it("reads the legacy format of servers before feature level 487", async () => {
        vi.useFakeTimers({now: now_seconds * 1000, toFake: ["Date"]});
        stub_fetch_sequence([
            success({
                presence: {
                    website: {status: "active", timestamp: now_seconds - 600},
                    aggregated: {status: "offline", timestamp: now_seconds - 600},
                },
            }),
            success({
                presence: {aggregated: {status: "idle", timestamp: now_seconds - 60}},
            }),
        ]);
        const {state, actions} = setup();
        await actions.load_user_presence(8);
        await actions.load_user_presence(12);
        vi.useRealTimers();
        expect(state.presences[8]).toEqual({
            active_timestamp: now_seconds - 600,
            idle_timestamp: now_seconds - 600,
            server_timestamp: now_seconds,
        });
        expect(state.presences[12]).toEqual({
            active_timestamp: undefined,
            idle_timestamp: now_seconds - 60,
            server_timestamp: now_seconds,
        });
    });

    it("counts a user without presence data as last active when they joined", async () => {
        vi.useFakeTimers({now: now_seconds * 1000, toFake: ["Date"]});
        stub_fetch_sequence([
            [
                400,
                {
                    result: "error",
                    msg: "No presence data for hamlet@zulip.com",
                    code: "BAD_REQUEST",
                },
            ],
        ]);
        const state = make_app_state();
        state.users[8]!.date_joined = "2025-11-20T11:00:00+00:00";
        const {actions} = setup(state);
        await actions.load_user_presence(8);
        vi.useRealTimers();
        expect(state.presences[8]).toEqual({
            active_timestamp: now_seconds - 10 * 24 * 60 * 60,
            idle_timestamp: undefined,
            server_timestamp: now_seconds,
        });
    });

    it("does nothing once the session ended", async () => {
        const session = new AbortController();
        const {state, actions} = setup(make_app_state(), session.signal);
        const request = Promise.withResolvers<Response>();
        vi.stubGlobal(
            "fetch",
            vi.fn<typeof fetch>(async () => await request.promise),
        );
        const loading = actions.load_user_presence(8);
        session.abort();
        request.reject(new DOMException("Aborted", "AbortError"));
        await loading;
        expect(state.presences[8]).toBeUndefined();
    });

    it("keeps presence that an event brought during the request", async () => {
        stub_fetch_sequence([
            success({server_timestamp: now_seconds - 100, presence: {active_timestamp: 5}}),
        ]);
        const {state, actions} = setup();
        const loading = actions.load_user_presence(8);
        apply_events(state, [
            {
                id: 1,
                type: "presence",
                user_id: 8,
                server_timestamp: now_seconds,
                presences: {8: {active_timestamp: now_seconds, idle_timestamp: now_seconds}},
            },
        ]);
        await loading;
        expect(state.presences[8]?.active_timestamp).toBe(now_seconds);
    });
});

describe("load_all_presences", () => {
    it("fetches, once, when everyone was last active", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({
                presences: {8: {active_timestamp: 100, idle_timestamp: 100}},
                server_timestamp: 1000,
                presence_last_update_id: 7,
            }),
        ]);
        const {state, actions} = setup();
        await actions.load_all_presences();
        await actions.load_all_presences();
        expect(state.has_all_presences).toBe(true);
        expect(state.presence_last_update_id).toBe(7);
        expect(state.presences[8]?.active_timestamp).toBe(100);
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/users/me/presence",
                params: {
                    status: "active",
                    ping_only: "false",
                    new_user_input: "false",
                    last_update_id: "-1",
                    history_limit_days: "365000",
                },
            },
        ]);
    });
});
