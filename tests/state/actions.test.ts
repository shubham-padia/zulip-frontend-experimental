// @vitest-environment jsdom

import {createEffect, createRoot, createStore, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {ServerEvent, UpdateMessageEvent} from "../../src/api/server_events.ts";
import {server_event_schema} from "../../src/api/server_events.ts";
import {server_message_schema} from "../../src/api/server_message.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {DataActions} from "../../src/state/action_types.ts";
import {create_actions} from "../../src/state/actions.ts";
import {apply_events} from "../../src/state/events.ts";
import {on_messages_moved} from "../../src/state/message_moves.ts";
import {narrow_key} from "../../src/state/narrow_key.ts";
import type {AppState, SentMessage} from "../../src/state/types.ts";
import {add_unread, set_unread_mention} from "../../src/state/unread.ts";
import {get_topic_visibility_policy} from "../../src/state/user_topics.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";
import {make_narrow_messages} from "../fixtures/feed_state.ts";
import {request_url, success_response} from "../fixtures/fetch.ts";
import type {FetchMock} from "../fixtures/server_payloads.ts";
import {
    requests_of,
    server_private_message,
    server_stream_message,
    server_subscription,
    stub_fetch_sequence,
    success,
} from "../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

// Ends each test's session, which may be waiting to try again.
const controllers: AbortController[] = [];
afterEach(() => {
    for (const controller of controllers.splice(0)) {
        controller.abort();
    }
});

function setup(state: AppState = make_app_state()): {
    state: AppState;
    actions: DataActions;
    on_log_out: ReturnType<typeof vi.fn>;
    restart_events: ReturnType<typeof vi.fn>;
    controller: AbortController;
} {
    const on_log_out = vi.fn();
    const restart_events = vi.fn();
    const controller = new AbortController();
    controllers.push(controller);
    const actions = create_actions({
        account,
        state,
        update(change) {
            change(state);
        },
        signal: controller.signal,
        queue_id: () => "q1",
        restart_events,
        max_message_id: () => 40,
        on_log_out,
        on_log_in: vi.fn(),
    });
    return {state, actions, on_log_out, restart_events, controller};
}

// Unread messages of two topics of a channel, one of them followed,
// and of a direct message conversation.
function make_unread_state(): AppState {
    const state = make_app_state();
    add_unread(state, 50, {stream_id: 9, topic: "lunch"});
    add_unread(state, 51, {stream_id: 9, topic: "lunch"});
    add_unread(state, 52, {stream_id: 9, topic: "dinner"});
    add_unread(state, 53, {conversation: "8"});
    set_unread_mention(state, 51, true);
    apply_events(state, [
        {
            id: 1,
            type: "user_topic",
            stream_id: 9,
            topic_name: "dinner",
            last_updated: 1_764_000_000,
            visibility_policy: 3,
        },
    ]);
    return state;
}

function messages_reply(
    ids: number[],
    found: {found_oldest?: boolean; found_newest?: boolean} = {},
): [number, unknown] {
    return success({
        messages: ids.map((id) => ({...server_stream_message({id}), flags: ["read"]})),
        found_oldest: found.found_oldest ?? false,
        found_newest: found.found_newest ?? true,
        found_anchor: false,
        history_limited: false,
    });
}

function error_reply(code: string, status = 400): [number, unknown] {
    return [status, {result: "error", msg: "", code}];
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe("load_narrow", () => {
    it("fetches the newest messages and the channel's topics", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({
                topics: [
                    {name: "lunch", max_id: 31},
                    {name: "dinner", max_id: 30},
                ],
            }),
            messages_reply([30, 31]),
        ]);
        const {state, actions} = setup();
        await actions.load_narrow({kind: "channel", channel_id: 9});
        await vi.waitFor(() => {
            expect(state.topics[9]).toEqual([
                {topic: "lunch", max_message_id: 31},
                {topic: "dinner", max_message_id: 30},
            ]);
        });
        const [topics_request, messages_request] = requests_of(fetch_mock);
        expect(topics_request).toEqual({
            method: "GET",
            path: "/users/me/9/topics",
            params: {allow_empty_topic_name: "true"},
        });
        expect(messages_request?.path).toBe("/messages");
        expect(messages_request?.params).toMatchObject({
            narrow: '[{"operator":"channel","operand":9}]',
            anchor: "newest",
            num_before: "100",
            num_after: "0",
        });
        expect(state.narrows["channel:9"]).toEqual({
            message_ids: [30, 31],
            found_oldest: false,
            found_newest: true,
            history_limited: false,
            loading: false,
            failed: false,
        });
        expect(state.messages[31]).toMatchObject({id: 31, topic: "lunch", is_read: true});
    });

    it("loads a narrow again whose loaded messages are gone", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({topics: []}),
            messages_reply([30], {found_oldest: true}),
        ]);
        const narrow: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
        const gone = {message_ids: [], found_newest: true, loading: false, failed: false};
        const state = make_app_state({
            narrows: {[narrow_key(narrow)]: {...gone, found_oldest: false}},
        });
        const {actions} = setup(state);
        await actions.load_narrow(narrow);
        await actions.load_narrow(narrow);
        const message_requests = requests_of(fetch_mock).filter(({path}) => path === "/messages");
        expect(message_requests).toHaveLength(1);
        expect(state.narrows[narrow_key(narrow)]?.message_ids).toEqual([30]);
    });

    it("loads a narrow once, and a channel's topics once", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({topics: []}),
            messages_reply([30]),
            messages_reply([30]),
        ]);
        const {actions} = setup();
        await actions.load_narrow({kind: "channel", channel_id: 9});
        await actions.load_narrow({kind: "channel", channel_id: 9});
        await actions.load_narrow({kind: "topic", channel_id: 9, topic: "lunch"});
        expect(requests_of(fetch_mock).map((request) => request.path)).toEqual([
            "/users/me/9/topics",
            "/messages",
            "/messages",
        ]);
    });

    it("tries the topics again after they failed to load", async () => {
        const fetch_mock = stub_fetch_sequence([
            error_reply("BAD_REQUEST", 500),
            messages_reply([30]),
            success({topics: [{name: "lunch", max_id: 30}]}),
            messages_reply([30]),
        ]);
        const {state, actions} = setup();
        await actions.load_narrow({kind: "channel", channel_id: 9});
        await actions.load_narrow({kind: "topic", channel_id: 9, topic: "lunch"});
        await vi.waitFor(() => {
            expect(state.topics[9]).toEqual([{topic: "lunch", max_message_id: 30}]);
        });
        expect(fetch_mock).toHaveBeenCalledTimes(4);
    });

    it("keeps messages that arrived while loading", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([30])]);
        const {state, actions} = setup(
            make_app_state({
                messages: {
                    5: make_channel_message({id: 5}),
                    6: make_channel_message({id: 6, stream_id: 10}),
                },
            }),
        );
        const loading = actions.load_narrow({kind: "dm", user_ids: [8]});
        expect(state.narrows["dm:8"]?.loading).toBe(true);
        apply_events(state, [
            {
                id: 1,
                type: "message",
                flags: [],
                message: {
                    id: 41,
                    type: "private",
                    sender_id: 8,
                    sender_full_name: "King Hamlet",
                    sender_email: "hamlet@zulip.com",
                    avatar_url: null,
                    timestamp: 1,
                    content: "<p>hi</p>",
                    is_me_message: false,
                    reactions: [],
                    submessages: [],
                    display_recipient: [
                        {id: 8, email: "hamlet@zulip.com", full_name: "King Hamlet"},
                        {id: 11, email: "iago@zulip.com", full_name: "Iago"},
                    ],
                },
            },
        ]);
        await loading;
        // The response's message 30 is a channel message, which the
        // test server returns for any narrow.
        expect(state.narrows["dm:8"]?.message_ids).toEqual([30, 41]);
        expect(fetch_mock).toHaveBeenCalledTimes(1);
    });

    it("does not add newer messages when the server has more", async () => {
        stub_fetch_sequence([messages_reply([30], {found_newest: false})]);
        const {state, actions} = setup(
            make_app_state({messages: {41: make_channel_message({id: 41})}}),
        );
        await actions.load_narrow({kind: "combined_feed"});
        expect(state.narrows["combined_feed"]?.message_ids).toEqual([30]);
    });

    it("keeps a stored message rather than its fetched copy", async () => {
        stub_fetch_sequence([messages_reply([30], {found_newest: true})]);
        const {state, actions} = setup(
            make_app_state({
                messages: {30: make_channel_message({id: 30, content: "<p>edited</p>"})},
            }),
        );
        await actions.load_narrow({kind: "combined_feed"});
        expect(state.messages[30]?.content).toBe("<p>edited</p>");
    });

    it("records fetched unread messages as unread", async () => {
        stub_fetch_sequence([
            success({topics: []}),
            success({
                messages: [
                    {...server_stream_message({id: 30}), flags: ["mentioned"]},
                    {...server_stream_message({id: 31}), flags: ["read", "mentioned"]},
                ],
                found_oldest: true,
                found_newest: true,
                found_anchor: false,
                history_limited: false,
            }),
        ]);
        const {state, actions} = setup();
        await actions.load_narrow({kind: "channel", channel_id: 9});
        expect(state.unread_message_ids).toEqual({30: true});
        expect(state.unread_mention_ids).toEqual({30: true});
        expect(state.unread_mention_count).toBe(1);
        expect(state.unread_channel_messages).toEqual({30: {stream_id: 9, topic: "lunch"}});
        expect(state.messages[30]?.is_read).toBe(false);
    });

    it("fetches a narrow once while a load at the same message runs", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([30])]);
        const {state, actions} = setup();
        const narrow: Narrow = {kind: "dm", user_ids: [8]};
        const first = actions.load_narrow(narrow, 30);
        await actions.load_narrow(narrow, 30);
        await first;
        expect(fetch_mock).toHaveBeenCalledTimes(1);
        expect(state.narrows["dm:8"]).toMatchObject({message_ids: [30], loading: false});
    });

    it("records a failure for every caller, and tries again on the next call", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST", 403), messages_reply([30])]);
        const {state, actions} = setup();
        const narrow: Narrow = {kind: "dm", user_ids: [8]};
        const first = actions.load_narrow(narrow);
        // A second caller, such as a feed shown again while the first
        // request runs, waits for nothing and learns from the state.
        await actions.load_narrow(narrow);
        await expect(first).rejects.toMatchObject({code: "BAD_REQUEST"});
        expect(state.narrows["dm:8"]).toMatchObject({loading: false, failed: true});
        await actions.load_narrow(narrow);
        expect(state.narrows["dm:8"]).toMatchObject({
            message_ids: [30],
            loading: false,
            failed: false,
        });
    });
});

describe("messages that failed to send", () => {
    const narrow: Narrow = {kind: "dm", user_ids: [8]};

    it("shows them among newer messages, as far as those are loaded", async () => {
        const fetch_mock = stub_fetch_sequence([
            messages_reply([45, 46], {found_newest: true}),
            messages_reply([30], {found_oldest: true}),
        ]);
        const {state, actions} = setup();
        actions.add_failed_message({kind: "dm", user_ids: [8]}, "hi", "a");
        actions.add_failed_message({kind: "dm", user_ids: [9]}, "elsewhere", "b");
        await actions.load_narrow(narrow);
        expect(state.narrows["dm:8"]?.message_ids).toEqual([45, 46]);
        await actions.load_older(narrow);
        expect(state.narrows["dm:8"]?.message_ids).toEqual([30, 40.01, 45, 46]);
        expect(fetch_mock).toHaveBeenCalledTimes(2);
    });

    it("asks the server only for ids that it knows", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([30])]);
        const {actions} = setup();
        await actions.load_narrow(narrow, 40.01);
        expect(requests_of(fetch_mock)[0]?.params["anchor"]).toBe("40");
    });
});

describe("preload_messages", () => {
    it("stores the newest messages of every narrow, and where they start", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([30, 31])]);
        const {state, actions} = setup();
        await actions.preload_messages();
        expect(requests_of(fetch_mock)[0]?.params).toMatchObject({
            narrow: "[]",
            anchor: "newest",
            num_before: "1000",
            num_after: "0",
        });
        expect(Object.keys(state.messages)).toEqual(["30", "31"]);
        expect(state.held_from_id).toBe(30);
        expect(state.narrows).toEqual({});
    });

    it("holds every message when the server has no older ones", async () => {
        stub_fetch_sequence([messages_reply([], {found_oldest: true})]);
        const {state, actions} = setup();
        await actions.preload_messages();
        expect(state.held_from_id).toBe(0);
    });

    it("drops a preload that a later one replaced", async () => {
        stub_fetch_sequence([messages_reply([30]), messages_reply([31])]);
        const {state, actions} = setup();
        await Promise.all([actions.preload_messages(), actions.preload_messages()]);
        expect(Object.keys(state.messages)).toEqual(["31"]);
        expect(state.held_from_id).toBe(31);
    });
});

describe("wait_for_first_narrow", () => {
    it("settles once a narrow's fetch settles", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST", 500)]);
        const {actions} = setup();
        let settled = false;
        const waiting = (async () => {
            await actions.wait_for_first_narrow();
            settled = true;
        })();
        await Promise.resolve();
        expect(settled).toBe(false);
        await expect(actions.load_narrow({kind: "dm", user_ids: [8]})).rejects.toThrow();
        await waiting;
        expect(settled).toBe(true);
    });

    it("settles after a few seconds when no narrow is fetched", async () => {
        vi.useFakeTimers();
        const {actions} = setup();
        let settled = false;
        const waiting = (async () => {
            await actions.wait_for_first_narrow();
            settled = true;
        })();
        await vi.advanceTimersByTimeAsync(2999);
        expect(settled).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        await waiting;
        expect(settled).toBe(true);
    });
});

describe("load_narrow after a failure", () => {
    const narrow: Narrow = {kind: "channel", channel_id: 9};
    const calls_for = (fetch_mock: FetchMock): number =>
        requests_of(fetch_mock).filter(({path}) => path === "/messages").length;

    // Answers message requests in turn, and others with an error.
    function stub_messages(replies: (() => Response)[]): FetchMock {
        const fetch_mock = vi.fn<typeof fetch>(async (input) => {
            await Promise.resolve();
            const reply =
                typeof input === "string" && input.startsWith("/json/messages")
                    ? replies.shift()
                    : undefined;
            return reply?.() ?? Response.json({}, {status: 400});
        });
        vi.stubGlobal("fetch", fetch_mock);
        return fetch_mock;
    }
    const bad_gateway = (): Response => new Response("", {status: 502});
    const messages = (): Response =>
        Response.json({
            result: "success",
            msg: "",
            messages: [{...server_stream_message({id: 30, stream_id: 9}), flags: ["read"]}],
            found_oldest: true,
            found_newest: true,
        });

    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("tries again by itself until the server answers", async () => {
        const fetch_mock = stub_messages([bad_gateway, bad_gateway, messages]);
        const {state, actions} = setup();
        await expect(actions.load_narrow(narrow)).rejects.toThrow();
        expect(state.narrows["channel:9"]?.failed).toBe(true);
        await vi.advanceTimersByTimeAsync(5000);
        expect(calls_for(fetch_mock)).toBe(3);
        expect(state.narrows["channel:9"]).toMatchObject({message_ids: [30], failed: false});
        await vi.advanceTimersByTimeAsync(100_000);
        expect(calls_for(fetch_mock)).toBe(3);
    });

    it("tries again as soon as the network is back", async () => {
        const fetch_mock = stub_messages([bad_gateway, messages]);
        const {state, actions} = setup();
        await expect(actions.load_narrow(narrow)).rejects.toThrow();
        await vi.advanceTimersByTimeAsync(0);
        window.dispatchEvent(new Event("online"));
        await vi.advanceTimersByTimeAsync(0);
        expect(calls_for(fetch_mock)).toBe(2);
        expect(state.narrows["channel:9"]?.failed).toBe(false);
    });

    it("does not try again for a view the user left, or after the session", async () => {
        const fetch_mock = stub_messages([bad_gateway, messages, bad_gateway]);
        const {actions, controller} = setup();
        await expect(actions.load_narrow(narrow)).rejects.toThrow();
        await actions.load_narrow({kind: "dm", user_ids: [8]});
        await vi.advanceTimersByTimeAsync(100_000);
        expect(calls_for(fetch_mock)).toBe(2);
        await expect(actions.load_narrow(narrow)).rejects.toThrow();
        controller.abort();
        await vi.advanceTimersByTimeAsync(100_000);
        expect(calls_for(fetch_mock)).toBe(3);
    });

    it("does not repeat a request that the server refused", async () => {
        const fetch_mock = stub_messages([
            () => Response.json({code: "BAD_REQUEST"}, {status: 403}),
        ]);
        const {actions} = setup();
        await expect(actions.load_narrow(narrow)).rejects.toThrow();
        await vi.advanceTimersByTimeAsync(100_000);
        expect(calls_for(fetch_mock)).toBe(1);
    });
});

describe("load_narrow with held messages", () => {
    function held_state(fields: Partial<AppState> = {}): AppState {
        return make_app_state({
            messages: {
                4: make_channel_message({id: 4}),
                5: make_channel_message({id: 5}),
                6: make_channel_message({id: 6, stream_id: 10}),
                7: make_channel_message({id: 7, topic: "dinner"}),
            },
            held_from_id: 5,
            topics: {},
            ...fields,
        });
    }

    it("shows the held messages at once, then the fetched ones", async () => {
        stub_fetch_sequence([success({topics: []}), messages_reply([3, 5, 7])]);
        const {state, actions} = setup(held_state());
        const loading = actions.load_narrow({kind: "channel", channel_id: 9});
        // Message 4 is older than the held messages, which may miss
        // some messages before it.
        expect(state.narrows["channel:9"]).toEqual({
            message_ids: [5, 7],
            found_oldest: false,
            found_newest: true,
            loading: true,
            failed: false,
        });
        await loading;
        expect(state.narrows["channel:9"]?.message_ids).toEqual([3, 5, 7]);
    });

    it("opens at a held message at once, but asks the server for one it lacks", async () => {
        const fetch_mock = stub_fetch_sequence([success({topics: []}), messages_reply([3, 5, 7])]);
        const narrow: Narrow = {kind: "channel", channel_id: 9};
        const {state, actions} = setup(held_state());
        const loading = actions.load_narrow(narrow, 5);
        expect(state.narrows["channel:9"]).toMatchObject({message_ids: [5, 7], loading: true});
        await loading;
        expect(state.narrows["channel:9"]?.message_ids).toEqual([3, 5, 7]);
        // It has the message now.
        await actions.load_narrow(narrow, 5);
        expect(fetch_mock).toHaveBeenCalledTimes(2);

        stub_fetch_sequence([success({topics: []}), messages_reply([3, 4, 5])]);
        const other = setup(held_state());
        const loading_older = other.actions.load_narrow(narrow, 4);
        expect(other.state.narrows["channel:9"]).toMatchObject({message_ids: [], loading: true});
        await loading_older;
        expect(other.state.narrows["channel:9"]?.message_ids).toEqual([3, 4, 5, 7]);
    });

    it("adds new messages to the held ones while loading", async () => {
        stub_fetch_sequence([success({topics: []}), messages_reply([5, 7, 8])]);
        const {state, actions} = setup(held_state());
        const narrow: Narrow = {kind: "topic", channel_id: 9, topic: "dinner"};
        const loading = actions.load_narrow(narrow);
        expect(state.narrows["topic:9:dinner"]?.message_ids).toEqual([7]);
        apply_events(state, [
            {
                id: 1,
                type: "message",
                flags: ["read"],
                message: {
                    id: 8,
                    type: "stream",
                    stream_id: 9,
                    subject: "dinner",
                    sender_id: 8,
                    sender_full_name: "King Hamlet",
                    sender_email: "hamlet@zulip.com",
                    avatar_url: null,
                    timestamp: 1,
                    content: "<p>hi</p>",
                    is_me_message: false,
                    reactions: [],
                    submessages: [],
                },
            },
        ]);
        expect(state.narrows["topic:9:dinner"]?.message_ids).toEqual([7, 8]);
        await loading;
    });

    it("shows at most one batch of held messages", async () => {
        const messages: AppState["messages"] = {};
        for (let id = 1; id <= 150; id += 1) {
            messages[id] = make_channel_message({id});
        }
        stub_fetch_sequence([messages_reply([150])]);
        const {state, actions} = setup(held_state({messages, held_from_id: 1}));
        const loading = actions.load_narrow({kind: "combined_feed"});
        const ids = state.narrows["combined_feed"]?.message_ids;
        expect(ids).toHaveLength(100);
        expect(ids?.[0]).toBe(51);
        await loading;
    });

    it("shows no held messages of a channel the user is not subscribed to", async () => {
        stub_fetch_sequence([success({topics: []}), messages_reply([6])]);
        const {state, actions} = setup(held_state({channels: {9: make_app_state().channels[9]!}}));
        const loading = actions.load_narrow({kind: "channel", channel_id: 10});
        expect(state.narrows["channel:10"]).toMatchObject({
            message_ids: [],
            found_newest: false,
        });
        await loading;
        // Nor in a search in it.
        stub_fetch_sequence([messages_reply([6])]);
        const search: Narrow = {
            kind: "filter",
            terms: [
                {operator: "channel", operand: 10, negated: false},
                {operator: "sender", operand: 8, negated: false},
            ],
        };
        const loading_search = actions.load_narrow(search);
        expect(state.narrows[narrow_key(search)]?.message_ids).toEqual([]);
        await loading_search;
    });

    it("loads the topics of a search's channel, for the sidebar", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({topics: [{name: "lunch", max_id: 5}]}),
            messages_reply([5]),
        ]);
        const {state, actions} = setup(held_state({topics: {9: []}}));
        await actions.load_narrow({
            kind: "filter",
            terms: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "search", operand: "soup", negated: false},
            ],
        });
        await vi.waitFor(() => {
            expect(state.topics[9]).toHaveLength(1);
        });
        expect(requests_of(fetch_mock)[0]?.path).toBe("/users/me/9/topics");
    });

    it("shows no held messages before the preload arrives", async () => {
        stub_fetch_sequence([success({topics: []}), messages_reply([5])]);
        const {state, actions} = setup(held_state({held_from_id: null}));
        const loading = actions.load_narrow({kind: "channel", channel_id: 9});
        expect(state.narrows["channel:9"]?.message_ids).toEqual([]);
        await loading;
    });

    it("leaves out local echoes that are still sending", async () => {
        stub_fetch_sequence([success({topics: []}), messages_reply([5])]);
        const {state, actions} = setup(
            held_state({
                messages: {
                    5: make_channel_message({id: 5}),
                    5.01: make_channel_message({id: 5.01, is_local_echo: true}),
                    5.02: make_channel_message({
                        id: 5.02,
                        is_local_echo: true,
                        failed_request: true,
                    }),
                },
            }),
        );
        const loading = actions.load_narrow({kind: "channel", channel_id: 9});
        expect(state.narrows["channel:9"]?.message_ids).toEqual([5, 5.02]);
        await loading;
    });

    it("drops the held messages when the fetch fails", async () => {
        stub_fetch_sequence([success({topics: []}), error_reply("BAD_REQUEST", 500)]);
        const {state, actions} = setup(held_state());
        await expect(actions.load_narrow({kind: "channel", channel_id: 9})).rejects.toThrow();
        expect(state.narrows["channel:9"]).toEqual({
            message_ids: [],
            found_oldest: false,
            found_newest: false,
            loading: false,
            failed: true,
        });
    });
});

describe("load_narrow with an anchor", () => {
    const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};

    it("fetches the messages around the anchor", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({topics: []}),
            messages_reply([20, 25, 30], {found_newest: false}),
        ]);
        const {state, actions} = setup();
        await actions.load_narrow(topic, 25);
        const messages_request = requests_of(fetch_mock).find(
            (request) => request.path === "/messages",
        );
        expect(messages_request?.params).toMatchObject({
            anchor: "25",
            include_anchor: "true",
            num_before: "50",
            num_after: "50",
        });
        expect(state.narrows["topic:9:lunch"]).toEqual({
            message_ids: [20, 25, 30],
            found_oldest: false,
            found_newest: false,
            history_limited: false,
            loading: false,
            failed: false,
        });
    });

    it("keeps a loaded narrow that has the anchor, and replaces one that does not", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({topics: []}),
            messages_reply([3, 4], {found_newest: false}),
        ]);
        const state = make_app_state({
            narrows: {
                "topic:9:lunch": {
                    message_ids: [30, 40],
                    found_oldest: false,
                    found_newest: true,
                    loading: false,
                    failed: false,
                },
            },
        });
        const {actions} = setup(state);
        await actions.load_narrow(topic, 40);
        await actions.load_narrow(topic, 35);
        expect(requests_of(fetch_mock).filter((request) => request.path === "/messages")).toEqual(
            [],
        );
        await actions.load_narrow(topic, 4);
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([3, 4]);
    });

    it("records a failure", async () => {
        stub_fetch_sequence([success({topics: []}), error_reply("BAD_REQUEST", 500)]);
        const {state, actions} = setup();
        await expect(actions.load_narrow(topic, 25)).rejects.toThrow();
        expect(state.narrows["topic:9:lunch"]).toMatchObject({loading: false, failed: true});
    });
});

describe("load_narrow with a date", () => {
    const dated: Narrow = {
        kind: "filter",
        terms: [
            {operator: "channel", operand: 9, negated: false},
            {operator: "date", operand: "2025-11-30", negated: false},
        ],
    };
    const key = narrow_key(dated);
    const midnight = new Date(2025, 10, 30);
    const seconds = midnight.getTime() / 1000;

    function timed_reply(timestamps: Record<number, number>): [number, unknown] {
        return success({
            messages: Object.entries(timestamps).map(([id, timestamp]) => ({
                ...server_stream_message({id: Number(id), timestamp}),
                flags: ["read"],
            })),
            found_oldest: false,
            found_newest: false,
            found_anchor: false,
            history_limited: false,
        });
    }

    it("fetches the messages around the day's local midnight", async () => {
        const fetch_mock = stub_fetch_sequence([timed_reply({20: seconds - 60, 25: seconds + 60})]);
        const {state, actions} = setup(make_app_state({fetched_topics: {9: true}}));
        await actions.load_narrow(dated);
        expect(requests_of(fetch_mock)[0]!.params).toMatchObject({
            narrow: JSON.stringify([{operator: "channel", operand: 9}]),
            anchor: "date",
            anchor_date: midnight.toISOString(),
            include_anchor: "true",
            num_before: "50",
            num_after: "50",
        });
        expect(state.narrows[key]?.message_ids).toEqual([20, 25]);
    });

    it("keeps a loaded narrow that has the day, and replaces one that does not", async () => {
        const fetch_mock = stub_fetch_sequence([timed_reply({40: seconds + 60})]);
        const state = make_app_state({
            messages: {
                30: make_channel_message({id: 30, timestamp: seconds - 60}),
                31: make_channel_message({id: 31, timestamp: seconds + 60}),
            },
            narrows: {
                [key]: {
                    message_ids: [30, 31],
                    found_oldest: false,
                    found_newest: false,
                    loading: false,
                    failed: false,
                },
            },
            fetched_topics: {9: true},
        });
        const {actions} = setup(state);
        await actions.load_narrow(dated);
        expect(fetch_mock).not.toHaveBeenCalled();
        state.messages[30] = make_channel_message({id: 30, timestamp: seconds + 30});
        await actions.load_narrow(dated);
        expect(state.narrows[key]?.message_ids).toEqual([40]);
    });

    it("opens at the newest messages on a server without the date anchor", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([30])]);
        const state = make_app_state({fetched_topics: {9: true}});
        state.realm.zulip_feature_level = 444;
        const {actions} = setup(state);
        await actions.load_narrow(dated);
        expect(requests_of(fetch_mock)[0]!.params).toMatchObject({anchor: "newest"});
    });
});

describe("load_newer", () => {
    const narrow = {kind: "topic", channel_id: 9, topic: "lunch"} as const;

    function with_narrow(fields: Partial<AppState["narrows"][string]> = {}): AppState {
        return make_app_state({
            narrows: {
                "topic:9:lunch": {
                    message_ids: [30, 31],
                    found_oldest: true,
                    found_newest: false,
                    loading: false,
                    failed: false,
                    ...fields,
                },
            },
        });
    }

    it("fetches the messages after the newest loaded one", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([40, 41], {found_newest: true})]);
        const {state, actions} = setup(with_narrow());
        await actions.load_newer(narrow);
        expect(requests_of(fetch_mock)[0]!.params).toMatchObject({
            anchor: "31",
            include_anchor: "false",
            num_before: "0",
            num_after: "100",
        });
        expect(state.narrows["topic:9:lunch"]).toEqual({
            message_ids: [30, 31, 40, 41],
            found_oldest: true,
            found_newest: true,
            loading: false,
            failed: false,
        });
    });

    it("adds a message that arrived while the newest ones loaded", async () => {
        stub_fetch_sequence([messages_reply([40, 41], {found_newest: true})]);
        const {state, actions} = setup(with_narrow());
        const loading = actions.load_newer(narrow);
        apply_events(state, [
            {
                id: 1,
                type: "message",
                flags: [],
                message: {
                    id: 45,
                    type: "stream",
                    stream_id: 9,
                    subject: "lunch",
                    sender_id: 8,
                    sender_full_name: "King Hamlet",
                    sender_email: "hamlet@zulip.com",
                    avatar_url: null,
                    timestamp: 1,
                    content: "<p>hi</p>",
                    is_me_message: false,
                    reactions: [],
                    submessages: [],
                },
            },
        ]);
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([30, 31]);
        await loading;
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([30, 31, 40, 41, 45]);
    });

    it("does nothing when there is nothing newer to load", async () => {
        const fetch_mock = stub_fetch_sequence([]);
        await setup(with_narrow({found_newest: true})).actions.load_newer(narrow);
        await setup(with_narrow({loading: true})).actions.load_newer(narrow);
        await setup(with_narrow({message_ids: []})).actions.load_newer(narrow);
        await setup().actions.load_newer(narrow);
        expect(fetch_mock).not.toHaveBeenCalled();
    });

    it("stops loading after a failure, and drops a replaced narrow's response", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST", 500), messages_reply([40])]);
        const failing = setup(with_narrow());
        await expect(failing.actions.load_newer(narrow)).rejects.toThrow();
        expect(failing.state.narrows["topic:9:lunch"]?.loading).toBe(false);
        const state = with_narrow();
        const {actions} = setup(state);
        const loading = actions.load_newer(narrow);
        state.narrows = {};
        await loading;
        expect(state.narrows).toEqual({});
    });
});

describe("load_narrow_edge", () => {
    const narrow = {kind: "topic", channel_id: 9, topic: "lunch"} as const;

    function with_narrow(fields: Partial<AppState["narrows"][string]> = {}): AppState {
        return make_app_state({
            narrows: {
                "topic:9:lunch": {
                    message_ids: [30, 31],
                    found_oldest: false,
                    found_newest: false,
                    loading: false,
                    failed: false,
                    ...fields,
                },
            },
        });
    }

    it("replaces the messages with the newest ones", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([50, 51], {found_newest: true})]);
        const {state, actions} = setup(with_narrow());
        await actions.load_narrow_edge(narrow, "newest");
        expect(requests_of(fetch_mock)[0]!.params).toMatchObject({
            anchor: "newest",
            num_before: "100",
            num_after: "0",
        });
        expect(state.narrows["topic:9:lunch"]).toMatchObject({
            message_ids: [50, 51],
            found_newest: true,
            loading: false,
        });
    });

    it("replaces the messages with the oldest ones", async () => {
        const fetch_mock = stub_fetch_sequence([
            messages_reply([1, 2], {found_oldest: true, found_newest: false}),
        ]);
        const {state, actions} = setup(with_narrow());
        await actions.load_narrow_edge(narrow, "oldest");
        expect(requests_of(fetch_mock)[0]!.params).toMatchObject({
            anchor: "0",
            num_before: "0",
            num_after: "100",
        });
        expect(state.narrows["topic:9:lunch"]).toMatchObject({
            message_ids: [1, 2],
            found_oldest: true,
            found_newest: false,
            loading: false,
        });
    });

    it("does nothing when the narrow has that end", async () => {
        const fetch_mock = stub_fetch_sequence([]);
        await setup(with_narrow({found_newest: true})).actions.load_narrow_edge(narrow, "newest");
        await setup(with_narrow({found_oldest: true})).actions.load_narrow_edge(narrow, "oldest");
        await setup(with_narrow({loading: true})).actions.load_narrow_edge(narrow, "newest");
        await setup().actions.load_narrow_edge(narrow, "newest");
        expect(fetch_mock).not.toHaveBeenCalled();
    });

    it("keeps the messages after a failure, and drops a replaced narrow's response", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST", 500), messages_reply([1])]);
        const failing = setup(with_narrow());
        await expect(failing.actions.load_narrow_edge(narrow, "oldest")).rejects.toThrow();
        expect(failing.state.narrows["topic:9:lunch"]).toMatchObject({
            message_ids: [30, 31],
            loading: false,
        });
        const state = with_narrow();
        const {actions} = setup(state);
        const loading = actions.load_narrow_edge(narrow, "oldest");
        state.narrows = {};
        await loading;
        expect(state.narrows).toEqual({});
    });
});

describe("find_message_id", () => {
    const narrow = {kind: "channel", channel_id: 9} as const;

    it("asks for the message at a date, or the oldest one", async () => {
        const fetch_mock = stub_fetch_sequence([
            messages_reply([42, 43]),
            messages_reply([7, 8]),
            messages_reply([]),
        ]);
        const {state, actions} = setup();
        const before = JSON.stringify(state);
        expect(
            await actions.find_message_id(narrow, {
                anchor: "date",
                date: "2026-11-02T00:00:00.000Z",
            }),
        ).toBe(42);
        expect(await actions.find_message_id(narrow, {anchor: "oldest"})).toBe(7);
        expect(await actions.find_message_id(narrow, {anchor: "oldest"})).toBeUndefined();
        const [date_request, oldest_request] = requests_of(fetch_mock);
        expect(date_request!.params).toMatchObject({
            narrow: JSON.stringify([{operator: "channel", operand: 9}]),
            anchor: "date",
            anchor_date: "2026-11-02T00:00:00.000Z",
            include_anchor: "true",
            num_before: "0",
            num_after: "1",
        });
        expect(oldest_request!.params).toMatchObject({anchor: "oldest"});
        expect(oldest_request!.params).not.toHaveProperty("anchor_date");
        // Only the id is wanted; the store is left alone.
        expect(JSON.stringify(state)).toBe(before);
    });
});

describe("load_older", () => {
    const narrow = {kind: "topic", channel_id: 9, topic: "lunch"} as const;

    function with_narrow(fields: Partial<AppState["narrows"][string]> = {}): AppState {
        return make_app_state({
            narrows: {
                "topic:9:lunch": {
                    message_ids: [30, 31],
                    found_oldest: false,
                    found_newest: true,
                    loading: false,
                    failed: false,
                    ...fields,
                },
            },
        });
    }

    it("fetches the messages before the oldest loaded one", async () => {
        const fetch_mock = stub_fetch_sequence([
            messages_reply([10, 20, 30], {found_oldest: true}),
        ]);
        const {state, actions} = setup(with_narrow());
        await actions.load_older(narrow);
        expect(requests_of(fetch_mock)[0]!.params).toMatchObject({
            narrow: '[{"operator":"channel","operand":9},{"operator":"topic","operand":"lunch"}]',
            anchor: "30",
            include_anchor: "false",
            num_before: "100",
        });
        expect(state.narrows["topic:9:lunch"]).toEqual({
            message_ids: [10, 20, 30, 31],
            found_oldest: true,
            found_newest: true,
            history_limited: false,
            loading: false,
            failed: false,
        });
    });

    it("does nothing when there is nothing older to load", async () => {
        const fetch_mock = stub_fetch_sequence([]);
        await setup(with_narrow({found_oldest: true})).actions.load_older(narrow);
        await setup(with_narrow({loading: true})).actions.load_older(narrow);
        await setup(with_narrow({message_ids: []})).actions.load_older(narrow);
        await setup().actions.load_older(narrow);
        expect(fetch_mock).not.toHaveBeenCalled();
    });

    it("stops loading after a failure", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST", 500)]);
        const {state, actions} = setup(with_narrow());
        await expect(actions.load_older(narrow)).rejects.toThrow();
        expect(state.narrows["topic:9:lunch"]?.loading).toBe(false);
    });

    it("drops the response of a narrow that was replaced", async () => {
        stub_fetch_sequence([messages_reply([10]), error_reply("BAD_REQUEST", 500)]);
        const state = with_narrow();
        const {actions} = setup(state);
        const loading = actions.load_older(narrow);
        state.narrows = {};
        await loading;
        expect(state.narrows).toEqual({});
        state.narrows = with_narrow().narrows;
        const failing = actions.load_older(narrow);
        state.narrows = {};
        await expect(failing).rejects.toThrow();
        expect(state.narrows).toEqual({});
    });
});

describe("changes that came without an event", () => {
    const lunch = {kind: "topic", channel_id: 9, topic: "lunch"} as const;
    const dinner = {kind: "topic", channel_id: 9, topic: "dinner"} as const;

    function response(message: Record<string, unknown>): [number, unknown] {
        return success({
            messages: [{...server_stream_message({id: 30, ...message}), flags: ["read"]}],
            found_oldest: true,
            found_newest: true,
            found_anchor: false,
            history_limited: false,
        });
    }

    function set_subscribed(app: ReturnType<typeof setup>, is_subscribed: boolean): void {
        const subscriptions = [server_subscription(9, "Denmark", "#76ce90")];
        const op = is_subscribed ? "add" : "remove";
        const events = [
            server_event_schema.parse({id: 1, type: "subscription", op, subscriptions}),
        ];
        app.actions.note_events(events);
        apply_events(app.state, events);
    }

    it.each([
        ["while still not subscribed", [false]],
        ["once subscribed again", [false, true]],
        ["to a spectator, who gets no events", []],
    ])("shows them %s", async (_name, subscription_changes) => {
        const replies = [
            response({subject: "lunch"}),
            response({subject: "dinner", content: "<p>new</p>"}),
        ];
        vi.stubGlobal(
            "fetch",
            vi.fn(async (url: string) => {
                await Promise.resolve();
                if (!url.includes("/messages")) {
                    return Response.json({result: "success", msg: "", topics: []});
                }
                const [status, body] = replies.shift()!;
                return Response.json(body, {status});
            }),
        );
        const app = setup(make_app_state({is_spectator: subscription_changes.length === 0}));
        const {state, actions} = app;
        await actions.load_narrow(lunch);
        // Marked as unread here a moment ago, which the server does
        // not know yet.
        add_unread(state, 30, {stream_id: 9, topic: "lunch"});
        for (const is_subscribed of subscription_changes) {
            set_subscribed(app, is_subscribed);
        }
        await actions.load_narrow(dinner);
        expect(state.messages[30]).toMatchObject({
            topic: "dinner",
            content: "<p>new</p>",
            is_read: false,
        });
        expect(state.unread_topic_counts).toEqual({9: {dinner: 1}});
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([]);
        expect(state.narrows["topic:9:dinner"]?.message_ids).toEqual([30]);
    });
});

describe("events that come while messages load", () => {
    const update_message: UpdateMessageEvent = {
        id: 1,
        type: "update_message",
        message_id: 30,
        message_ids: [30],
        flags: [],
        edit_timestamp: 1_764_000_100,
        rendering_only: false,
    };

    // Loads the topic, whose response the server made before these
    // events, which come first.
    async function load_during(
        events: ServerEvent[],
        later_replies: [number, unknown][] = [],
    ): Promise<AppState> {
        const answer = Promise.withResolvers<undefined>();
        const replies = [
            success({
                messages: [30, 31].map((id) => ({...server_stream_message({id}), flags: []})),
                found_oldest: true,
                found_newest: true,
                found_anchor: false,
                history_limited: false,
            }),
            ...later_replies,
        ];
        vi.stubGlobal(
            "fetch",
            vi.fn(async (url: string) => {
                if (!url.includes("/messages")) {
                    return Response.json({result: "success", msg: "", topics: []});
                }
                await answer.promise;
                const [status, body] = replies.shift()!;
                return Response.json(body, {status});
            }),
        );
        const {state, actions} = setup();
        const loading = actions.load_narrow({kind: "topic", channel_id: 9, topic: "lunch"});
        actions.note_events(events);
        apply_events(state, events);
        answer.resolve(undefined);
        await loading;
        return state;
    }

    it("shows a reaction", async () => {
        const state = await load_during([
            {
                id: 1,
                type: "reaction",
                op: "add",
                message_id: 30,
                user_id: 8,
                emoji_name: "octopus",
                emoji_code: "1f419",
                reaction_type: "unicode_emoji",
            },
        ]);
        expect(state.messages[30]?.reactions.map(({emoji_name}) => emoji_name)).toEqual([
            "octopus",
        ]);
        expect(state.messages[31]?.reactions).toEqual([]);
    });

    it("shows an edit", async () => {
        const state = await load_during([
            {...update_message, rendered_content: "<p>new</p>", is_me_message: false},
        ]);
        expect(state.messages[30]).toMatchObject({
            content: "<p>new</p>",
            last_edit_timestamp: 1_764_000_100,
        });
    });

    it("leaves out a deleted message", async () => {
        const state = await load_during([
            {
                id: 1,
                type: "delete_message",
                message_type: "stream",
                message_ids: [30],
                stream_id: 9,
                topic: "lunch",
            },
        ]);
        expect(state.messages[30]).toBeUndefined();
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([31]);
        expect(state.unread_message_ids).toEqual({31: true});
    });

    it("keeps the flags the user changed elsewhere", async () => {
        const flag = (name: string, all = false): ServerEvent => ({
            id: 1,
            type: "update_message_flags",
            op: "add",
            flag: name,
            messages: all ? [] : [30],
            all,
        });
        let state = await load_during([
            flag("read"),
            flag("starred"),
            flag("collapsed"),
            flag("hide_link_previews"),
        ]);
        expect(state.unread_message_ids).toEqual({31: true});
        expect(state.messages[30]).toMatchObject({
            is_read: true,
            is_starred: true,
            is_collapsed: true,
            hide_link_previews: true,
        });
        state = await load_during([flag("read", true)]);
        expect(state.unread_message_ids).toEqual({});
    });

    it("shows a vote in a poll", async () => {
        const state = await load_during([
            {
                id: 1,
                type: "submessage",
                message_id: 30,
                submessage_id: 5,
                sender_id: 8,
                msg_type: "widget",
                content: "{}",
            },
        ]);
        expect(state.messages[30]?.submessages.map(({id}) => id)).toEqual([5]);
    });

    it("takes out messages that moved away", async () => {
        const state = await load_during([
            {...update_message, stream_id: 9, orig_subject: "lunch", subject: "dinner"},
        ]);
        expect(state.messages[30]).toMatchObject({topic: "dinner"});
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([31]);
    });

    it("fetches messages that moved in", async () => {
        const state = await load_during(
            [
                {
                    ...update_message,
                    message_id: 29,
                    message_ids: [29],
                    stream_id: 9,
                    orig_subject: "dinner",
                    subject: "lunch",
                },
            ],
            [messages_reply([29, 30, 31], {found_oldest: true})],
        );
        await vi.waitFor(() => {
            expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([29, 30, 31]);
        });
    });
});

describe("refresh_topics", () => {
    it("keeps topics newer than the server's list", async () => {
        stub_fetch_sequence([
            success({
                topics: [
                    {name: "lunch", max_id: 30},
                    {name: "dinner", max_id: 20},
                ],
            }),
            success({topics: []}),
        ]);
        const {state, actions} = setup(
            make_app_state({
                messages: {41: make_channel_message({id: 41, topic: "Lunch"})},
                unread_message_ids: {40: true},
                topics: {
                    9: [
                        // A deleted message, no longer known.
                        {topic: "gone", max_message_id: 50},
                        {topic: "Lunch", max_message_id: 41},
                        {topic: "tea", max_message_id: 40},
                        {topic: "old", max_message_id: 10},
                    ],
                },
            }),
        );
        await actions.refresh_topics(9);
        expect(state.topics[9]).toEqual([
            {topic: "Lunch", max_message_id: 41},
            {topic: "tea", max_message_id: 40},
            {topic: "dinner", max_message_id: 20},
        ]);
        // The channel was unsubscribed meanwhile.
        await actions.refresh_topics(10);
        expect(state.topics[10]).toBeUndefined();
    });
});

describe("load_channel_topics", () => {
    it("fetches a channel's topics once, and again after a failure", async () => {
        const fetch_mock = stub_fetch_sequence([
            error_reply("BAD_REQUEST"),
            success({topics: [{name: "dinner", max_id: 20}]}),
        ]);
        const {state, actions} = setup();
        actions.load_channel_topics(10);
        // Fetching, so not again.
        actions.load_channel_topics(10);
        await vi.waitFor(() => {
            expect(fetch_mock).toHaveBeenCalledTimes(1);
        });
        // Wait for the failure to be handled.
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        actions.load_channel_topics(10);
        actions.load_channel_topics(10);
        await vi.waitFor(() => {
            expect(state.topics[10]).toEqual([{topic: "dinner", max_message_id: 20}]);
        });
        actions.load_channel_topics(10);
        expect(fetch_mock).toHaveBeenCalledTimes(2);
    });

    it("tries again by itself while the server is down", async () => {
        vi.useFakeTimers();
        const fetch_mock = stub_fetch_sequence([
            error_reply("BAD_REQUEST", 502),
            error_reply("BAD_REQUEST", 502),
            error_reply("BAD_REQUEST", 502),
            success({topics: [{name: "dinner", max_id: 20}]}),
        ]);
        const {state, actions} = setup();
        actions.load_channel_topics(10);
        await vi.advanceTimersByTimeAsync(0);
        // The user comes back to the channel meanwhile.
        actions.load_channel_topics(10);
        await vi.advanceTimersByTimeAsync(100_000);
        vi.useRealTimers();
        expect(state.topics[10]).toEqual([{topic: "dinner", max_message_id: 20}]);
        expect(fetch_mock).toHaveBeenCalledTimes(4);
    });
});

describe("fetch_channel_topics", () => {
    it("waits for the channel's topics, fetching them once", async () => {
        const fetch_mock = stub_fetch_sequence([
            error_reply("BAD_REQUEST"),
            success({topics: [{name: "dinner", max_id: 20}]}),
        ]);
        const {state, actions} = setup();
        await expect(actions.fetch_channel_topics(10)).rejects.toThrow();
        // A failed request is made again.
        actions.load_channel_topics(10);
        // This waits for the request load_channel_topics made.
        await actions.fetch_channel_topics(10);
        expect(state.topics[10]).toEqual([{topic: "dinner", max_message_id: 20}]);
        await actions.fetch_channel_topics(10);
        expect(fetch_mock).toHaveBeenCalledTimes(2);
    });
});

describe("refresh_shown_narrow", () => {
    const narrow: Narrow = {kind: "dm", user_ids: [8]};

    // A session that shows a conversation with these messages, and
    // has just replaced its state after its events were lost.
    async function show_and_replace(
        ids: number[],
        replies: Parameters<typeof stub_fetch_sequence>[0],
    ): Promise<{
        fetch_mock: FetchMock;
        state: AppState;
        actions: DataActions;
        controller: AbortController;
    }> {
        const fetch_mock = stub_fetch_sequence([
            messages_reply([1]),
            messages_reply(ids),
            ...replies,
        ]);
        const {state, actions, controller} = setup();
        await actions.load_narrow({kind: "dm", user_ids: [9]});
        await actions.load_narrow(narrow);
        const new_state = make_app_state();
        actions.carry_over(new_state);
        Object.assign(state, new_state);
        fetch_mock.mockClear();
        return {fetch_mock, state, actions, controller};
    }

    it("goes on showing the narrow, and forgets the others", async () => {
        const {state} = await show_and_replace([30, 31], []);
        expect(Object.keys(state.narrows)).toEqual(["dm:8"]);
        expect(state.narrows["dm:8"]).toMatchObject({message_ids: [30, 31], loading: false});
        expect(Object.keys(state.messages)).toEqual(["30", "31"]);
    });

    it("fetches the messages again around the one being read", async () => {
        const {fetch_mock, state, actions} = await show_and_replace(
            [30, 31, 32],
            [messages_reply([30, 32, 33])],
        );
        state.messages[30]!.content = "<p>before an edit</p>";
        await actions.refresh_shown_narrow(30);
        expect(requests_of(fetch_mock)[0]!.params).toMatchObject({
            anchor: "30",
            include_anchor: "true",
            num_before: "50",
            num_after: "50",
        });
        // 31 was deleted, and 33 sent, while the events were lost.
        expect(state.narrows["dm:8"]).toMatchObject({
            message_ids: [30, 32, 33],
            caught_up_from_id: 32,
            caught_up_to_id: 33,
        });
        expect(state.messages[31]).toBeUndefined();
        expect(state.messages[30]!.content).not.toBe("<p>before an edit</p>");
    });

    it("keeps the messages, and tries again, while the server is unreachable", async () => {
        const {fetch_mock, state, actions} = await show_and_replace(
            [30],
            [error_reply("BAD_RESPONSE", 502), messages_reply([30])],
        );
        vi.useFakeTimers();
        const refreshing = actions.refresh_shown_narrow(undefined);
        await vi.advanceTimersByTimeAsync(0);
        expect(state.narrows["dm:8"]).toMatchObject({message_ids: [30], failed: false});
        await vi.advanceTimersByTimeAsync(2000);
        await refreshing;
        expect(fetch_mock).toHaveBeenCalledTimes(2);
        expect(state.narrows["dm:8"]).not.toHaveProperty("caught_up_from_id");
    });

    it("gives up on a narrow the user left, or when the session ends", async () => {
        vi.useFakeTimers();
        const left = await show_and_replace(
            [30],
            [error_reply("BAD_RESPONSE", 502), messages_reply([40])],
        );
        const refreshing = left.actions.refresh_shown_narrow(30);
        await vi.advanceTimersByTimeAsync(0);
        await left.actions.load_narrow({kind: "dm", user_ids: [9]});
        await vi.advanceTimersByTimeAsync(2000);
        await refreshing;
        expect(Object.keys(left.state.narrows)).toEqual(["dm:9"]);
        expect(left.state.messages[30]).toBeUndefined();

        const ended = await show_and_replace([30], [error_reply("BAD_RESPONSE", 502)]);
        const refreshing_ended = ended.actions.refresh_shown_narrow(30);
        await vi.advanceTimersByTimeAsync(0);
        ended.controller.abort();
        await refreshing_ended;
        expect(ended.fetch_mock).toHaveBeenCalledTimes(1);
    });

    it("shows a narrow that the server fails to answer as failed", async () => {
        const {state, actions} = await show_and_replace([30], [error_reply("BAD_REQUEST", 500)]);
        await expect(actions.refresh_shown_narrow(30)).rejects.toThrow();
        expect(state.narrows["dm:8"]).toMatchObject({message_ids: [], failed: true});
        expect(state.messages[30]).toBeUndefined();
    });

    it("shows a narrow that the server refuses as empty", async () => {
        stub_fetch_sequence([error_reply("BAD_NARROW"), error_reply("BAD_REQUEST")]);
        const {state, actions} = setup();
        const empty = {
            message_ids: [],
            found_oldest: true,
            found_newest: true,
            loading: false,
            failed: false,
        };
        await actions.load_narrow({kind: "dm", user_ids: [99]});
        expect(state.narrows["dm:99"]).toMatchObject(empty);
        await actions.load_narrow({kind: "dm", user_ids: [98]}, 30);
        expect(state.narrows["dm:98"]).toMatchObject(empty);
    });

    it("loads an empty narrow afresh, and does nothing without a narrow", async () => {
        const {state, actions} = await show_and_replace([], [messages_reply([30])]);
        await actions.refresh_shown_narrow(undefined);
        expect(state.narrows["dm:8"]?.message_ids).toEqual([30]);
        const fetch_mock = stub_fetch_sequence([]);
        await setup().actions.refresh_shown_narrow(undefined);
        // Or for one that the app has forgotten meanwhile.
        const {state: other_state, actions: other_actions} = await show_and_replace([30], []);
        other_state.narrows = {};
        await other_actions.refresh_shown_narrow(30);
        const {state: new_state, actions: new_actions} = setup();
        new_actions.carry_over(new_state);
        expect(fetch_mock).not.toHaveBeenCalled();
    });
});

describe("refresh_narrow", () => {
    it("replaces a loaded narrow's ids with the newest ones", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([30, 31])]);
        const state = make_app_state({
            messages: {5: make_channel_message({id: 5})},
            narrows: {
                "channel:9": {
                    message_ids: [5],
                    found_oldest: true,
                    found_newest: true,
                    loading: false,
                    failed: false,
                },
            },
        });
        const {actions} = setup(state);
        await actions.refresh_narrow("channel:9");
        expect(requests_of(fetch_mock)[0]?.params["anchor"]).toBe("newest");
        expect(state.narrows["channel:9"]).toEqual({
            message_ids: [30, 31],
            found_oldest: false,
            found_newest: true,
            history_limited: false,
            loading: false,
            failed: false,
        });
    });

    it("fetches a narrow's messages again for load_narrow_updates", async () => {
        stub_fetch_sequence([messages_reply([30])]);
        const state = make_app_state({
            narrows: {
                "channel:9": {
                    message_ids: [5],
                    found_oldest: true,
                    found_newest: true,
                    loading: false,
                    failed: false,
                },
            },
        });
        const {actions} = setup(state);
        await actions.load_narrow_updates({kind: "channel", channel_id: 9});
        expect(state.narrows["channel:9"]?.message_ids).toEqual([30]);
    });

    it("fetches the messages again from where a narrow below the newest starts", async () => {
        const fetch_mock = stub_fetch_sequence([
            messages_reply([5, 7, 8], {found_oldest: true, found_newest: false}),
        ]);
        const state = make_app_state({
            messages: {5: make_channel_message({id: 5}), 6: make_channel_message({id: 6})},
            narrows: {
                "channel:9": {
                    message_ids: [5, 6],
                    found_oldest: true,
                    found_newest: false,
                    loading: false,
                    failed: false,
                },
            },
        });
        const {actions} = setup(state);
        await actions.refresh_narrow("channel:9");
        expect(requests_of(fetch_mock)[0]?.params).toMatchObject({
            anchor: "5",
            include_anchor: "true",
            num_before: "0",
        });
        expect(state.narrows["channel:9"]).toEqual({
            message_ids: [5, 7, 8],
            found_oldest: false,
            found_newest: false,
            history_limited: false,
            loading: false,
            failed: false,
        });
    });

    it("ignores unknown narrows and narrows dropped during the request", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([30])]);
        const state = make_app_state({
            narrows: {
                "channel:9": {
                    message_ids: [],
                    found_oldest: true,
                    found_newest: true,
                    loading: false,
                    failed: false,
                },
            },
        });
        const {actions} = setup(state);
        await actions.refresh_narrow("channel:10");
        await actions.refresh_narrow("search:x");
        expect(fetch_mock).not.toHaveBeenCalled();
        const refreshing = actions.refresh_narrow("channel:9");
        Reflect.deleteProperty(state.narrows, "channel:9");
        await refreshing;
        expect(state.narrows["channel:9"]).toBeUndefined();
    });
});

describe("send_message", () => {
    it("shows a local echo, then moves it to the server id", async () => {
        vi.useFakeTimers({now: 1_764_500_000_500, toFake: ["Date"]});
        const fetch_mock = stub_fetch_sequence([success({id: 42})]);
        const state = make_app_state({
            narrows: {
                "topic:9:lunch": {
                    message_ids: [3],
                    found_oldest: true,
                    found_newest: true,
                    loading: false,
                    failed: false,
                },
            },
        });
        const {actions} = setup(state);
        const sending = actions.send_message(
            {kind: "channel", channel_id: 9, topic: "lunch"},
            '1 < 2 & "yes"\nI\'m sure',
        );
        expect(state.messages[40.01]).toEqual({
            id: 40.01,
            type: "stream",
            stream_id: 9,
            topic: "lunch",
            topic_links: [],
            sender_id: 11,
            sender_full_name: "Iago",
            sender_email: "iago@zulip.com",
            avatar_url: null,
            timestamp: 1_764_500_000,
            content: "<p>1 &lt; 2 &amp; &quot;yes&quot;<br>\nI&#39;m sure</p>",
            reactions: [],
            submessages: [],
            is_read: true,
            is_starred: false,
            hide_link_previews: false,
            is_collapsed: false,
            is_mentioned: false,
            is_stream_wildcard_mentioned: false,
            is_topic_wildcard_mentioned: false,
            is_mentioned_directly: false,
            has_alert_word: false,
            is_me_message: false,
            is_local_echo: true,
            last_edit_timestamp: undefined,
            last_moved_timestamp: undefined,
            is_historical: false,
        });
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([3, 40.01]);
        await sending;
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/messages",
                params: {
                    type: "stream",
                    to: "9",
                    topic: "lunch",
                    content: '1 < 2 & "yes"\nI\'m sure',
                    queue_id: "q1",
                    local_id: "40.01",
                    read_by_sender: "true",
                },
            },
        ]);
        expect(state.messages[40.01]).toBeUndefined();
        expect(state.messages[42]).toMatchObject({id: 42, is_local_echo: false});
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([3, 42]);
    });

    it("renders the local echo's Markdown as the server would", async () => {
        stub_fetch_sequence([success({id: 42}), success({id: 43})]);
        const {state, actions} = setup();
        const sending = actions.send_message(
            {kind: "channel", channel_id: 9, topic: "lunch"},
            "**Lunch** with @**King Hamlet** and @**Iago** in #**Verona**?",
        );
        expect(state.messages[40.01]).toMatchObject({
            content:
                '<p><strong>Lunch</strong> with <span class="user-mention" data-user-id="8">@King Hamlet</span> and <span class="user-mention" data-user-id="11">@Iago</span> in <a class="stream" data-stream-id="10" href="/#narrow/channel/10-Verona">#Verona</a>?</p>',
            is_mentioned: true,
            is_me_message: false,
        });
        await sending;
        expect(state.messages[42]?.content).toContain("<strong>Lunch</strong>");
        expect(state.messages[42]?.is_mentioned).toBe(true);

        const sending_tex = actions.send_message({kind: "dm", user_ids: [8]}, "$$x^2$$ *hi*");
        expect(state.messages[42.01]).toMatchObject({
            content: "<p>$$x^2$$ *hi*</p>",
            is_mentioned: false,
        });
        await sending_tex;
    });

    it("keeps the server's message when its event came first", async () => {
        stub_fetch_sequence([success({id: 42})]);
        const {state, actions} = setup();
        const sending = actions.send_message({kind: "dm", user_ids: [8]}, "hi");
        expect(state.messages[40.01]).toMatchObject({type: "private", recipient_ids: [8, 11]});
        apply_events(state, [
            {
                id: 1,
                type: "message",
                flags: ["read"],
                local_message_id: "40.01",
                message: {
                    id: 42,
                    type: "private",
                    sender_id: 11,
                    sender_full_name: "Iago",
                    sender_email: "iago@zulip.com",
                    avatar_url: null,
                    timestamp: 1,
                    content: "<p>hi</p>",
                    is_me_message: false,
                    reactions: [],
                    submessages: [],
                    display_recipient: [
                        {id: 8, email: "hamlet@zulip.com", full_name: "King Hamlet"},
                        {id: 11, email: "iago@zulip.com", full_name: "Iago"},
                    ],
                },
            },
        ]);
        await sending;
        expect(Object.keys(state.messages)).toEqual(["42"]);
        expect(state.messages[42]?.timestamp).toBe(1);
    });

    it("drops a confirmed echo whose server message is already stored", async () => {
        stub_fetch_sequence([success({id: 42})]);
        const {state, actions} = setup();
        const sending = actions.send_message(
            {kind: "channel", channel_id: 9, topic: "lunch"},
            "hi",
        );
        state.messages[42] = make_channel_message({id: 42, content: "<p>server</p>"});
        await sending;
        expect(Object.keys(state.messages)).toEqual(["42"]);
        expect(state.messages[42]?.content).toBe("<p>server</p>");
    });

    it("uses ids above every known message and survives an unknown sender", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions} = setup(
            make_app_state({users: {}, messages: {50: make_channel_message({id: 50})}}),
        );
        const on_failed = vi.fn();
        const sending = actions.send_message(
            {kind: "channel", channel_id: 9, topic: "lunch"},
            "hi",
            {on_failed},
        );
        expect(state.messages[50.01]).toMatchObject({sender_full_name: "", sender_email: ""});
        await expect(sending).rejects.toMatchObject({code: "BAD_REQUEST"});
        expect(on_failed).toHaveBeenCalledExactlyOnceWith();
        expect(state.messages[50.01]).toMatchObject({is_local_echo: true, failed_request: true});
    });

    it("counts a message as sent when its event came but the answer was lost", async () => {
        const answer = Promise.withResolvers<Response>();
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => answer.promise),
        );
        const {actions} = setup();
        const sent: SentMessage[] = [];
        const sending = actions.send_message({kind: "dm", user_ids: [8]}, "hi", {
            on_sent(message) {
                sent.push(message);
            },
        });
        actions.note_delivered(40.01, 42);
        answer.reject(new TypeError("Failed to fetch"));
        await sending;
        expect(sent).toEqual([{message_id: 42, automatic_new_visibility_policy: undefined}]);
    });

    it("asks for events again when that of a sent message does not come", async () => {
        vi.useFakeTimers();
        stub_fetch_sequence([success({id: 42}), success({id: 43})]);
        const {actions, restart_events} = setup();
        await actions.send_message({kind: "dm", user_ids: [8]}, "hi");
        actions.note_delivered(40.01, 42);
        await vi.advanceTimersByTimeAsync(10_000);
        expect(restart_events).not.toHaveBeenCalled();
        await actions.send_message({kind: "dm", user_ids: [8]}, "again");
        await vi.advanceTimersByTimeAsync(4000);
        expect(restart_events).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1000);
        expect(restart_events).toHaveBeenCalledTimes(1);
        vi.useRealTimers();
    });

    it("has a sent message in the store when it tells of it", async () => {
        stub_fetch_sequence([success({id: 42})]);
        const [state, set_state] = createStore(make_app_state());
        const actions = create_actions({
            account,
            state,
            update: set_state,
            signal: new AbortController().signal,
            queue_id: () => "q1",
            restart_events: vi.fn(),
            max_message_id: () => 40,
            on_log_out: vi.fn(),
            on_log_in: vi.fn(),
        });
        const contents: (string | undefined)[] = [];
        await actions.send_message({kind: "dm", user_ids: [8]}, "hi", {
            on_sent({message_id}) {
                contents.push(state.messages[message_id]?.content);
            },
        });
        expect(contents).toEqual(["<p>hi</p>"]);
    });

    it("tells of a failed message whose event comes later", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {actions} = setup();
        const on_delivered_late = vi.fn();
        await expect(
            actions.send_message({kind: "dm", user_ids: [8]}, "hi", {on_delivered_late}),
        ).rejects.toThrow();
        expect(on_delivered_late).not.toHaveBeenCalled();
        actions.note_delivered(40.01, 42);
        actions.note_delivered(40.01, 42);
        expect(on_delivered_late).toHaveBeenCalledTimes(1);
    });

    it("shows a failed message in a view fetched while it was sent", async () => {
        const {state, actions} = setup(
            make_app_state({
                narrows: {
                    "dm:8": {
                        message_ids: [],
                        found_oldest: true,
                        found_newest: true,
                        loading: false,
                        failed: false,
                    },
                },
            }),
        );
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const sending = actions.send_message({kind: "dm", user_ids: [8]}, "hi");
        state.narrows["dm:8"]!.message_ids = [];
        await expect(sending).rejects.toThrow();
        expect(state.narrows["dm:8"]?.message_ids).toEqual([40.01]);
    });

    it("tells the sender the server's answer", async () => {
        stub_fetch_sequence([
            success({id: 42, automatic_new_visibility_policy: 3}),
            success({id: 43}),
            error_reply("BAD_REQUEST"),
        ]);
        const {actions} = setup();
        const sent: SentMessage[] = [];
        const on_sent = (message: SentMessage): void => {
            sent.push(message);
        };
        await actions.send_message({kind: "channel", channel_id: 9, topic: "lunch"}, "hi", {
            on_sent,
        });
        await actions.send_message({kind: "dm", user_ids: [8]}, "hi", {on_sent});
        await expect(
            actions.send_message({kind: "channel", channel_id: 9, topic: "plans"}, "hi", {
                on_sent,
            }),
        ).rejects.toThrow();
        expect(sent).toEqual([
            {message_id: 42, automatic_new_visibility_policy: "followed"},
            {message_id: 43, automatic_new_visibility_policy: undefined},
        ]);
    });

    it("tells of a failure before it shows, with the message's draft", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST"), success({id: 42})]);
        const {state, actions} = setup();
        const failures: (boolean | undefined)[] = [];
        const options = {
            draft_id: "a",
            on_failed(): void {
                failures.push(state.messages[40.01]?.failed_request);
            },
        };
        await expect(
            actions.send_message({kind: "dm", user_ids: [8]}, "hi", options),
        ).rejects.toThrow();
        expect(failures).toEqual([undefined]);
        expect(state.messages[40.01]).toMatchObject({failed_request: true, draft_id: "a"});
        await actions.send_message({kind: "dm", user_ids: [8]}, "hi", options);
        expect(state.messages[42]?.draft_id).toBeUndefined();
    });

    it("finds out whether a message was sent", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({messages: [{content: "hi"}, {content: "bye"}]}),
            success({messages: [{content: "bye"}]}),
        ]);
        const {actions} = setup();
        const lunch = {kind: "channel" as const, channel_id: 9, topic: "lunch"};
        expect(await actions.was_message_sent(lunch, "hi", 40)).toBe(true);
        expect(await actions.was_message_sent({kind: "dm", user_ids: [8]}, "hi", 40)).toBe(false);
        const [in_channel, in_dm] = requests_of(fetch_mock).map(({params}) => params);
        expect(in_channel).toMatchObject({anchor: "40", num_before: "0", apply_markdown: "false"});
        const operators = (params: typeof in_channel): string[] =>
            [...(params?.["narrow"] ?? "").matchAll(/"operator":"([^"]+)"/g)].map(
                ([, name]) => name!,
            );
        expect(operators(in_channel)).toEqual(["channel", "topic", "sender"]);
        // The same text in another topic is another message.
        expect(in_channel?.["narrow"]).toContain('"operand":"lunch"');
        expect(operators(in_dm)).toEqual(["dm", "sender"]);
    });

    it("shows messages that failed before", () => {
        const {state, actions} = setup();
        actions.add_failed_message({kind: "dm", user_ids: [8]}, "*first*", "a");
        actions.add_failed_message({kind: "dm", user_ids: [8]}, "second", "b");
        expect(state.local_echo_ids).toEqual([40.01, 40.02]);
        expect(state.messages[40.01]).toMatchObject({
            is_local_echo: true,
            failed_request: true,
            draft_id: "a",
            content: "<p><em>first</em></p>",
        });
    });

    it("gives no message an id that the server could give", () => {
        const {state, actions} = setup();
        for (let count = 0; count < 101; count += 1) {
            actions.add_failed_message({kind: "dm", user_ids: [8]}, "hi", "a");
        }
        expect(state.local_echo_ids).toHaveLength(101);
        expect(state.local_echo_ids).not.toContain(41);
    });

    it("dismisses a failed message", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const state = make_app_state({
            narrows: {
                "topic:9:lunch": {
                    message_ids: [3],
                    found_oldest: true,
                    found_newest: true,
                    loading: false,
                    failed: false,
                },
            },
        });
        const {actions} = setup(state);
        await expect(
            actions.send_message({kind: "channel", channel_id: 9, topic: "lunch"}, "hi"),
        ).rejects.toThrow();
        actions.dismiss_failed_message(3);
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([3, 40.01]);
        actions.dismiss_failed_message(40.01);
        expect(state.messages[40.01]).toBeUndefined();
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([3]);
    });
});

// Solid would report a read that looks as if the effect depended on it.
it("sends requests when called from an effect", async () => {
    const topics = [{name: "lunch", max_id: 4}];
    const messages = {
        messages: [],
        found_newest: true,
        found_oldest: true,
        found_anchor: false,
        history_limited: false,
    };
    const fetch_mock = stub_fetch_sequence([
        success({topics}),
        success({subscribed_channel_ids: [9]}),
        success({topics}),
        success({rendered: "<p>hi</p>"}),
        success(messages),
    ]);
    const [state, set_state] = createStore(
        make_app_state({
            channels: {9: make_channel({stream_id: 9, name: "design"})},
            channel_subscribers: {9: {status: "loaded", subscribed: {8: true}}},
        }),
    );
    const actions = create_actions({
        account,
        state,
        update: set_state,
        signal: new AbortController().signal,
        queue_id: () => "q1",
        restart_events: vi.fn(),
        max_message_id: () => 40,
        on_log_out: vi.fn(),
        on_log_in: vi.fn(),
    });
    let loads: Promise<unknown> | undefined;
    const dispose = createRoot((dispose_root) => {
        createEffect(
            () => 8,
            (user_id) => {
                actions.load_channel_topics(9);
                loads = Promise.all([
                    actions.load_channel_subscribers(9),
                    actions.load_user_subscriptions(user_id),
                    actions.fetch_channel_topics(10),
                    actions.render_message("hi", {channel_id: 9}),
                    actions.get_topic_placement(9, "lunch", 4),
                ]);
            },
        );
        return dispose_root;
    });
    flush();
    await loads;
    flush();
    expect(state.user_subscriptions[8]).toEqual({status: "loaded", subscribed: {9: true}});
    expect(requests_of(fetch_mock).map(({path}) => path)).toEqual([
        "/users/me/9/topics",
        "/users/8/channels",
        "/users/me/10/topics",
        "/messages/render",
        "/messages",
    ]);
    dispose();
});

describe("load_channel_subscribers", () => {
    it("fetches a channel's subscribers once, keeping changes made meanwhile", async () => {
        const fetch_mock = stub_fetch_sequence([success({subscribers: [8, 11, 12]})]);
        const {state, actions} = setup();
        const loading = actions.load_channel_subscribers(9);
        expect(state.channel_subscribers[9]).toEqual({status: "loading", subscribed: {}});
        apply_events(state, [
            {id: 1, type: "subscription", op: "peer_remove", stream_ids: [9], user_ids: [12]},
            {id: 2, type: "subscription", op: "peer_add", stream_ids: [9], user_ids: [20]},
        ]);
        // Whoever asks meanwhile waits for the same request.
        await actions.load_channel_subscribers(9);
        expect(state.channel_subscribers[9]?.status).toBe("loaded");
        await loading;
        expect(state.channel_subscribers[9]).toEqual({
            status: "loaded",
            subscribed: {8: true, 11: true, 20: true},
        });
        await actions.load_channel_subscribers(9);
        expect(requests_of(fetch_mock)).toEqual([
            {method: "GET", path: "/streams/9/members", params: {}},
        ]);
    });

    it("tries again after a failure", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST", 500), success({subscribers: [8]})]);
        const {state, actions} = setup();
        await expect(actions.load_channel_subscribers(9)).rejects.toThrow();
        expect(state.channel_subscribers[9]?.status).toBe("failed");
        await actions.load_channel_subscribers(9);
        expect(state.channel_subscribers[9]).toEqual({status: "loaded", subscribed: {8: true}});
    });

    it("tries again by itself while the server is down", async () => {
        vi.useFakeTimers();
        const fetch_mock = stub_fetch_sequence([
            error_reply("BAD_REQUEST", 502),
            error_reply("BAD_REQUEST", 502),
            error_reply("BAD_REQUEST", 502),
            success({subscribers: [8]}),
        ]);
        const {state, actions} = setup();
        await expect(actions.load_channel_subscribers(9)).rejects.toThrow();
        // The user tries again meanwhile.
        await expect(actions.load_channel_subscribers(9)).rejects.toThrow();
        expect(state.channel_subscribers[9]?.status).toBe("failed");
        await vi.advanceTimersByTimeAsync(100_000);
        vi.useRealTimers();
        expect(state.channel_subscribers[9]).toEqual({status: "loaded", subscribed: {8: true}});
        expect(fetch_mock).toHaveBeenCalledTimes(4);
    });

    it("drops a response that comes after the state was replaced", async () => {
        stub_fetch_sequence([success({subscribers: [8]}), error_reply("BAD_REQUEST", 500)]);
        const {state, actions} = setup();
        const loading = actions.load_channel_subscribers(9);
        state.channel_subscribers = {};
        await loading;
        expect(state.channel_subscribers).toEqual({});
        const failing = actions.load_channel_subscribers(10);
        state.channel_subscribers = {};
        await expect(failing).rejects.toThrow();
        expect(state.channel_subscribers).toEqual({});
    });
});

describe("channel subscriptions", () => {
    it("subscribes to and unsubscribes from channels by name", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success(), error_reply("BAD_REQUEST")]);
        const {actions} = setup(
            make_app_state({
                unsubscribed_channels: {11: make_channel_info({stream_id: 11, name: "Scotland"})},
            }),
        );
        await actions.subscribe_to_channel(11);
        await actions.unsubscribe_from_channel(9);
        // Channels the user is already in, or not in, need nothing.
        await actions.subscribe_to_channel(9);
        await actions.unsubscribe_from_channel(11);
        await expect(actions.subscribe_to_channel(11)).rejects.toThrow();
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/users/me/subscriptions",
                params: {subscriptions: '[{"name":"Scotland"}]'},
            },
            {
                method: "DELETE",
                path: "/users/me/subscriptions",
                params: {subscriptions: '["Denmark"]'},
            },
            {
                method: "POST",
                path: "/users/me/subscriptions",
                params: {subscriptions: '[{"name":"Scotland"}]'},
            },
        ]);
    });

    it("subscribes other users to a channel", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const {actions} = setup(
            make_app_state({
                unsubscribed_channels: {11: make_channel_info({stream_id: 11, name: "Scotland"})},
            }),
        );
        await actions.subscribe_users_to_channel(9, [8, 12]);
        // Also to channels they are not subscribed to themselves.
        await actions.subscribe_users_to_channel(11, [8]);
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/users/me/subscriptions",
                params: {subscriptions: '[{"name":"Denmark"}]', principals: "[8,12]"},
            },
            {
                method: "POST",
                path: "/users/me/subscriptions",
                params: {subscriptions: '[{"name":"Scotland"}]', principals: "[8]"},
            },
        ]);
    });

    it("subscribes to and unsubscribes from archived channels", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const {actions} = setup(
            make_app_state({
                archived_channels: {
                    11: make_channel_info({stream_id: 11, name: "Scotland", is_archived: true}),
                    12: make_channel({stream_id: 12, name: "Rome", is_archived: true}),
                },
            }),
        );
        await actions.subscribe_to_channel(11);
        await actions.unsubscribe_from_channel(12);
        await actions.subscribe_to_channel(12);
        await actions.unsubscribe_from_channel(11);
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/users/me/subscriptions",
                params: {subscriptions: '[{"name":"Scotland"}]'},
            },
            {
                method: "DELETE",
                path: "/users/me/subscriptions",
                params: {subscriptions: '["Rome"]'},
            },
        ]);
    });

    it("creates a channel", async () => {
        const fetch_mock = stub_fetch_sequence([success({subscribed: {"11": ["Rome"]}})]);
        const {actions} = setup();
        await actions.create_channel({
            name: "Rome",
            description: "The eternal city",
            invite_only: true,
            is_web_public: false,
            history_public_to_subscribers: true,
            principals: [11],
            announce: false,
            is_default_stream: true,
            folder_id: 3,
            default_code_block_language: "python",
            default_push_notifications: true,
            group_settings: {
                can_send_message_group: 2,
                can_administer_channel_group: {direct_members: [11], direct_subgroups: []},
            },
        });
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/users/me/subscriptions",
                params: {
                    subscriptions: '[{"name":"Rome","description":"The eternal city"}]',
                    invite_only: "true",
                    is_web_public: "false",
                    history_public_to_subscribers: "true",
                    principals: "[11]",
                    announce: "false",
                    is_default_stream: "true",
                    folder_id: "3",
                    default_code_block_language: "python",
                    default_push_notifications: "true",
                    can_send_message_group: "2",
                    can_administer_channel_group: '{"direct_members":[11],"direct_subgroups":[]}',
                },
            },
        ]);
    });
});

describe("user group and invitation requests", () => {
    it("creates, edits and deactivates user groups", async () => {
        const fetch_mock = stub_fetch_sequence([
            success(),
            success(),
            success(),
            success(),
            success(),
            success(),
            success(),
        ]);
        const {actions} = setup();
        await actions.create_user_group({
            name: "hamletcharacters",
            description: "Characters of Hamlet",
            members: [8, 11],
            subgroups: [30],
            permissions: {
                can_manage_group: {direct_members: [11], direct_subgroups: []},
                can_join_group: 9,
            },
        });
        await actions.update_user_group(31, {name: "hamlet", description: "Who is who"});
        await actions.update_user_group(31, {
            permissions: [
                {setting: "can_mention_group", new_value: 14, old_value: 15},
                {setting: "can_leave_group", new_value: 9, old_value: 15},
            ],
        });
        await actions.update_user_group(31, {deactivated: false});
        await actions.update_user_group_membership(31, "members", {add: [12], delete: []});
        await actions.update_user_group_membership(31, "subgroups", {add: [], delete: [30]});
        await actions.deactivate_user_group(31);
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/user_groups/create",
                params: {
                    name: "hamletcharacters",
                    description: "Characters of Hamlet",
                    members: "[8,11]",
                    subgroups: "[30]",
                    can_manage_group: '{"direct_members":[11],"direct_subgroups":[]}',
                    can_join_group: "9",
                },
            },
            {
                method: "PATCH",
                path: "/user_groups/31",
                params: {name: "hamlet", description: "Who is who"},
            },
            {
                method: "PATCH",
                path: "/user_groups/31",
                params: {
                    can_mention_group: '{"new":14,"old":15}',
                    can_leave_group: '{"new":9,"old":15}',
                },
            },
            {method: "PATCH", path: "/user_groups/31", params: {deactivated: "false"}},
            {method: "POST", path: "/user_groups/31/members", params: {add: "[12]"}},
            {method: "POST", path: "/user_groups/31/subgroups", params: {delete: "[30]"}},
            {method: "POST", path: "/user_groups/31/deactivate", params: {}},
        ]);
    });

    it("sends invitations and creates invitation links", async () => {
        const fetch_mock = stub_fetch_sequence([
            success(),
            success({invite_link: "http://localhost:9991/join/abc/"}),
        ]);
        const {actions} = setup();
        const invitation = {
            invite_as: 400,
            expires_in_minutes: 14_400,
            include_realm_default_subscriptions: false,
            stream_ids: [9],
            group_ids: [30],
        };
        await actions.send_invites({
            ...invitation,
            emails: ["newbie@zulip.com", "other@zulip.com"],
            notify_referrer_on_join: true,
            welcome_message_custom_text: "Welcome!",
        });
        expect(
            await actions.create_invite_link({
                ...invitation,
                expires_in_minutes: null,
                include_realm_default_subscriptions: true,
                stream_ids: [],
            }),
        ).toBe("http://localhost:9991/join/abc/");
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/invites",
                params: {
                    invite_as: "400",
                    invite_expires_in_minutes: "14400",
                    include_realm_default_subscriptions: "false",
                    stream_ids: "[9]",
                    group_ids: "[30]",
                    welcome_message_custom_text: "Welcome!",
                    invitee_emails: "newbie@zulip.com,other@zulip.com",
                    notify_referrer_on_join: "true",
                },
            },
            {
                method: "POST",
                path: "/invites/multiuse",
                params: {
                    invite_as: "400",
                    invite_expires_in_minutes: "null",
                    include_realm_default_subscriptions: "true",
                    stream_ids: "[]",
                    group_ids: "[30]",
                },
            },
        ]);
    });
});

describe("mark_as_read", () => {
    function unread_state(): AppState {
        return make_app_state({
            messages: {
                30: make_channel_message({id: 30, is_read: false}),
                31: make_channel_message({id: 31, is_read: false}),
            },
            unread_message_ids: {30: true, 31: true, 32: true, 33: true},
            unread_channel_messages: {30: {stream_id: 9, topic: "lunch"}},
            unread_direct_messages: {33: "8"},
            unread_mention_ids: {31: true},
        });
    }

    it("marks messages as read at once and sends one batch", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const {state, actions} = setup(unread_state());
        const first = actions.mark_as_read([30, 30, 99]);
        const second = actions.mark_as_read([31, 40.01]);
        expect(state.unread_message_ids).toEqual({32: true, 33: true});
        expect(state.unread_channel_messages).toEqual({});
        expect(state.messages[30]?.is_read).toBe(true);
        await Promise.all([first, second]);
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/messages/flags",
                params: {messages: "[30,31]", op: "add", flag: "read"},
            },
        ]);
        await actions.mark_as_read([30]);
        expect(fetch_mock).toHaveBeenCalledTimes(1);
    });

    it("sends large sets in batches", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const ids = Array.from({length: 1500}, (_, index) => index + 1);
        const {actions} = setup(
            make_app_state({unread_message_ids: Object.fromEntries(ids.map((id) => [id, true]))}),
        );
        await actions.mark_as_read(ids);
        expect(
            requests_of(fetch_mock).map((request) => request.params["messages"]!.split(",").length),
        ).toEqual([1000, 500]);
    });

    it("restores the unread state after a failure, and sends again on the next call", async () => {
        const fetch_mock = stub_fetch_sequence([error_reply("BAD_REQUEST"), success()]);
        const {state, actions} = setup(unread_state());
        const before = structuredClone(state);
        const first = actions.mark_as_read([30]);
        // Joins the failing batch.
        const second = actions.mark_as_read([31, 33]);
        expect(state.unread_message_ids).toEqual({32: true});
        expect(state.unread_direct_message_counts).toEqual({});
        await expect(first).rejects.toThrow();
        await expect(second).rejects.toThrow();
        // The server still has them as unread, so the UI does too.
        expect(state.unread_message_ids).toEqual(before.unread_message_ids);
        expect(state.unread_channel_messages).toEqual(before.unread_channel_messages);
        expect(state.unread_direct_message_counts).toEqual({"8": 1});
        expect(state.unread_mention_ids).toEqual({31: true});
        expect(state.unread_mention_count).toBe(1);
        expect(state.messages[30]?.is_read).toBe(false);
        expect(state.messages[31]?.is_read).toBe(false);
        await actions.mark_as_read([30]);
        expect(requests_of(fetch_mock).map((request) => request.params["messages"])).toEqual([
            "[30,31,33]",
            "[30]",
        ]);
        expect(state.unread_message_ids).toEqual({31: true, 32: true, 33: true});
    });

    it("keeps messages read, and sends again, while the server is unreachable", async () => {
        vi.useFakeTimers();
        const fetch_mock = stub_fetch_sequence([
            error_reply("BAD_RESPONSE", 502),
            error_reply("RATE_LIMIT_HIT", 429),
            success(),
        ]);
        const {state, actions} = setup(unread_state());
        const marking = actions.mark_as_read([30]);
        await vi.advanceTimersByTimeAsync(0);
        expect(fetch_mock).toHaveBeenCalledTimes(1);
        expect(state.unread_message_ids[30]).toBeUndefined();

        // A new register does not know yet that it was read.
        const new_state = unread_state();
        actions.carry_over(new_state);
        expect(new_state.unread_message_ids).toEqual({31: true, 32: true, 33: true});

        await vi.advanceTimersByTimeAsync(5000);
        await marking;
        expect(requests_of(fetch_mock).map((request) => request.params["messages"])).toEqual([
            "[30]",
            "[30]",
            "[30]",
        ]);
        expect(state.unread_message_ids[30]).toBeUndefined();
        vi.useRealTimers();
    });

    it("sends earlier changes again at once when the user makes another", async () => {
        const fetch_mock = stub_fetch_sequence([
            error_reply("BAD_RESPONSE", 502),
            success(),
            success(),
        ]);
        const {actions} = setup(unread_state());
        const first = actions.mark_as_read([30]);
        await vi.waitFor(() => {
            expect(fetch_mock).toHaveBeenCalledTimes(1);
        });
        // The answer is in, and the wait has started.
        await new Promise((resolve) => setTimeout(resolve, 0));
        vi.useFakeTimers();
        const second = actions.mark_as_read([31]);
        await Promise.all([first, second]);
        expect(requests_of(fetch_mock).map((request) => request.params["messages"])).toEqual([
            "[30]",
            "[30,31]",
        ]);
        vi.useRealTimers();
    });

    it("passes the session's signal to its requests", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const {actions, controller} = setup(unread_state());
        await actions.mark_as_read([30]);
        expect(fetch_mock.mock.calls[0]![1]!.signal).toBe(controller.signal);
    });
});

// A batch of as many messages, up to the newest id.
function history_reply(newest_id: number, size: number, timestamp: number): [number, unknown] {
    return success({
        messages: Array.from({length: size}, (_value, index) => ({
            ...server_stream_message({id: newest_id - size + 1 + index}),
            timestamp,
            flags: ["read"],
        })),
        found_oldest: false,
        found_newest: true,
        found_anchor: false,
        history_limited: false,
    });
}

describe("load_recent_view_history", () => {
    it("fetches the newest messages over all conversations", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([10, 20], {found_oldest: true})]);
        const {state, actions} = setup();
        await actions.load_recent_view_history();
        expect(requests_of(fetch_mock)[0]!.params).toMatchObject({
            narrow: "[]",
            anchor: "newest",
            num_before: "1000",
            num_after: "0",
        });
        expect(state.recent_view_history).toEqual({
            status: "loaded",
            oldest_message_id: 10,
            found_oldest: true,
        });
        expect(state.messages[20]?.id).toBe(20);
        expect(state.narrows).toEqual({});
    });

    it("goes on until it has a good part of the history", async () => {
        vi.useFakeTimers();
        const batch = (newest: number, size: number): [number, unknown] =>
            messages_reply(
                Array.from({length: size}, (_value, index) => newest - size + 1 + index),
            );
        const fetch_mock = stub_fetch_sequence([
            batch(20_000, 1000),
            batch(19_000, 2000),
            batch(17_000, 2000),
            batch(15_000, 2000),
            batch(13_000, 2000),
        ]);
        const {state, actions} = setup();
        const loaded = actions.load_recent_view_history();
        await vi.advanceTimersByTimeAsync(0);
        expect(state.recent_view_history).toEqual({
            status: "loading",
            oldest_message_id: 19_001,
            found_oldest: false,
        });
        await vi.advanceTimersByTimeAsync(1000);
        await loaded;
        expect(
            requests_of(fetch_mock).map(({params}) => [params["anchor"], params["num_before"]]),
        ).toEqual([
            ["newest", "1000"],
            ["19001", "2000"],
            ["17001", "2000"],
            ["15001", "2000"],
            ["13001", "2000"],
        ]);
        expect(state.recent_view_history).toEqual({
            status: "loaded",
            oldest_message_id: 11_001,
            found_oldest: false,
        });
    });

    it("goes back 180 days, but not beyond 25,000 messages", async () => {
        vi.useFakeTimers();
        const count_requests = async (days_ago: number): Promise<number> => {
            const timestamp = Date.now() / 1000 - days_ago * 24 * 60 * 60;
            // 1,000 messages, then 2,000 each time.
            const batches = Array.from({length: 20}, (_value, batch) => {
                const size = batch === 0 ? 1000 : 2000;
                return history_reply(100_000 - batch * 2000, size, timestamp);
            });
            const fetch_mock = stub_fetch_sequence(batches);
            const loaded = setup().actions.load_recent_view_history();
            await vi.advanceTimersByTimeAsync(5000);
            await loaded;
            return fetch_mock.mock.calls.length;
        };
        expect(await count_requests(181)).toBe(5);
        expect(await count_requests(179)).toBe(13);
    });

    it("fetches one batch for a visitor who is not logged in", async () => {
        const ids = Array.from({length: 1000}, (_value, index) => index + 1);
        const fetch_mock = stub_fetch_sequence([messages_reply(ids)]);
        const {actions} = setup(make_app_state({is_spectator: true}));
        await actions.load_recent_view_history();
        expect(fetch_mock).toHaveBeenCalledTimes(1);
    });

    it("fetches only once", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([10], {found_oldest: true})]);
        const {actions} = setup();
        await Promise.all([actions.load_recent_view_history(), actions.load_recent_view_history()]);
        await actions.load_recent_view_history();
        expect(fetch_mock).toHaveBeenCalledTimes(1);
    });

    it("records a failure, and tries again on the next call", async () => {
        const fetch_mock = stub_fetch_sequence([
            error_reply("BAD_REQUEST", 500),
            messages_reply([10], {found_oldest: true}),
        ]);
        const {state, actions} = setup();
        await expect(actions.load_recent_view_history()).rejects.toThrow();
        expect(state.recent_view_history.status).toBe("failed");
        await actions.load_recent_view_history();
        expect(fetch_mock).toHaveBeenCalledTimes(2);
        expect(state.recent_view_history.status).toBe("loaded");
    });
});

describe("load_more_recent_view_history", () => {
    it("fetches older messages from the oldest one fetched", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([3, 5], {found_oldest: true})]);
        const {state, actions} = setup(
            make_app_state({
                recent_view_history: {status: "loaded", oldest_message_id: 10, found_oldest: false},
            }),
        );
        await actions.load_more_recent_view_history();
        expect(requests_of(fetch_mock)[0]!.params).toMatchObject({
            narrow: "[]",
            anchor: "10",
            num_before: "2000",
        });
        expect(state.recent_view_history).toEqual({
            status: "loaded",
            oldest_message_id: 3,
            found_oldest: true,
        });
    });

    it("goes on for 25,000 messages, and to the oldest unread message", async () => {
        vi.useFakeTimers();
        const count_requests = async (oldest_unread_id: number): Promise<number> => {
            const fetch_mock = stub_fetch_sequence(
                Array.from({length: 20}, (_value, batch) =>
                    history_reply(99_999 - batch * 2000, 2000, 1000),
                ),
            );
            const {actions} = setup(
                make_app_state({
                    unread_message_ids: {[oldest_unread_id]: true, 200_000: true},
                    recent_view_history: {
                        status: "loaded",
                        oldest_message_id: 100_000,
                        found_oldest: false,
                    },
                }),
            );
            const loaded = actions.load_more_recent_view_history();
            await vi.advanceTimersByTimeAsync(5000);
            await loaded;
            return fetch_mock.mock.calls.length;
        };
        expect(await count_requests(99_000)).toBe(13);
        expect(await count_requests(71_000)).toBe(15);
    });

    it("does nothing when there is nothing older or a fetch is running", async () => {
        const fetch_mock = stub_fetch_sequence([]);
        for (const history of [
            {status: "loaded", oldest_message_id: 10, found_oldest: true},
            {status: "loading", oldest_message_id: undefined, found_oldest: false},
        ] satisfies AppState["recent_view_history"][]) {
            await setup(
                make_app_state({recent_view_history: history}),
            ).actions.load_more_recent_view_history();
        }
        expect(fetch_mock).not.toHaveBeenCalled();
    });
});

describe("mark_narrow_as_read", () => {
    function flags_reply(
        last_processed_id: number | null,
        found_newest: boolean,
    ): [number, unknown] {
        return success({
            processed_count: 1000,
            updated_count: 1000,
            first_processed_id: last_processed_id === null ? null : 1,
            last_processed_id,
            found_oldest: true,
            found_newest,
        });
    }

    it("marks a topic's unread messages as read in batches from the oldest", async () => {
        const fetch_mock = stub_fetch_sequence([flags_reply(1500, false), flags_reply(2400, true)]);
        const {actions} = setup();
        await actions.mark_narrow_as_read({kind: "topic", channel_id: 9, topic: "lunch"});
        const requests = requests_of(fetch_mock);
        expect(requests.map((request) => request.path)).toEqual([
            "/messages/flags/narrow",
            "/messages/flags/narrow",
        ]);
        expect(requests[0]?.params).toEqual({
            narrow: JSON.stringify([
                {operator: "is", operand: "unread"},
                {operator: "channel", operand: 9},
                {operator: "topic", operand: "lunch"},
            ]),
            anchor: "oldest",
            include_anchor: "false",
            num_before: "0",
            num_after: "1000",
            op: "add",
            flag: "read",
        });
        expect(requests[1]?.params["anchor"]).toBe("1500");
    });

    it("stops when there was nothing to mark", async () => {
        const fetch_mock = stub_fetch_sequence([flags_reply(null, false)]);
        const {actions} = setup();
        await actions.mark_narrow_as_read({kind: "dm", user_ids: [8]});
        expect(requests_of(fetch_mock)[0]?.params["narrow"]).toBe(
            JSON.stringify([
                {operator: "is", operand: "unread"},
                {operator: "dm", operand: [8]},
            ]),
        );
        expect(fetch_mock).toHaveBeenCalledTimes(1);
    });

    it("shows a channel as read before the server answers", async () => {
        stub_fetch_sequence([flags_reply(52, true)]);
        const {state, actions} = setup(make_unread_state());
        const marking = actions.mark_narrow_as_read({kind: "channel", channel_id: 9});
        expect(state.unread_message_ids).toEqual({53: true});
        expect(state.unread_topic_counts[9] ?? {}).toEqual({});
        expect(state.unread_mention_ids).toEqual({});
        await marking;
        expect(state.unread_message_ids).toEqual({53: true});
    });

    it("shows only the messages it is sure of as read", async () => {
        const by_hamlet = make_channel_message({id: 50, sender_id: 8});
        const terms: NarrowCanonicalTerm[] = [{operator: "sender", operand: 8, negated: false}];
        stub_fetch_sequence([flags_reply(50, true)]);
        const {state, actions} = setup({...make_unread_state(), messages: {50: by_hamlet}});
        await actions.mark_narrow_as_read({kind: "filter", terms});
        expect(state.unread_message_ids).toEqual({51: true, 52: true, 53: true});
    });

    it("makes the messages that a failed request did not reach unread again", async () => {
        stub_fetch_sequence([flags_reply(50, false), error_reply("BAD_REQUEST")]);
        const {state, actions} = setup(make_unread_state());
        await expect(
            actions.mark_narrow_as_read({kind: "channel", channel_id: 9}),
        ).rejects.toThrow();
        expect(state.unread_message_ids).toEqual({51: true, 52: true, 53: true});
        expect(state.unread_topic_counts[9]).toEqual({lunch: 1, dinner: 1});
        expect(state.unread_mention_ids).toEqual({51: true});
    });
});

describe("mark_narrow_as_unread", () => {
    it("marks all of a topic's messages as unread in batches from the oldest", async () => {
        const batch = (last_processed_id: number, found_newest: boolean): [number, unknown] =>
            success({
                processed_count: 1000,
                updated_count: 1000,
                first_processed_id: 1,
                last_processed_id,
                found_oldest: true,
                found_newest,
            });
        const fetch_mock = stub_fetch_sequence([batch(1500, false), batch(2400, true)]);
        const {actions} = setup();
        await actions.mark_narrow_as_unread({kind: "topic", channel_id: 9, topic: "lunch"});
        const requests = requests_of(fetch_mock);
        expect(requests[0]?.params).toEqual({
            narrow: JSON.stringify([
                {operator: "channel", operand: 9},
                {operator: "topic", operand: "lunch"},
            ]),
            anchor: "oldest",
            include_anchor: "false",
            num_before: "0",
            num_after: "1000",
            op: "remove",
            flag: "read",
        });
        expect(requests[1]?.params["anchor"]).toBe("1500");
        expect(requests).toHaveLength(2);
    });
});

describe("set_topic_visibility_policy", () => {
    it("sends the API's number for each policy", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success(), success(), success()]);
        const {actions} = setup();
        await actions.set_topic_visibility_policy(9, "lunch", "muted");
        await actions.set_topic_visibility_policy(9, "lunch", "unmuted");
        await actions.set_topic_visibility_policy(9, "lunch", "followed");
        await actions.set_topic_visibility_policy(9, "lunch", undefined);
        const requests = requests_of(fetch_mock);
        expect(requests[0]).toEqual({
            method: "POST",
            path: "/user_topics",
            params: {stream_id: "9", topic: "lunch", visibility_policy: "1"},
        });
        expect(requests.map((request) => request.params["visibility_policy"])).toEqual([
            "1",
            "2",
            "3",
            "0",
        ]);
    });

    it("shows the policy before the server answers, and undoes it on failure", async () => {
        stub_fetch_sequence([success(), error_reply("BAD_REQUEST")]);
        const {state, actions} = setup();
        const following = actions.set_topic_visibility_policy(9, "lunch", "followed");
        expect(get_topic_visibility_policy(state, 9, "lunch")).toBe("followed");
        await following;
        const muting = actions.set_topic_visibility_policy(9, "lunch", "muted");
        expect(get_topic_visibility_policy(state, 9, "lunch")).toBe("muted");
        await expect(muting).rejects.toThrow();
        expect(get_topic_visibility_policy(state, 9, "lunch")).toBe("followed");
    });
});

describe("send_submessage", () => {
    it("posts the widget's event", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const {actions} = setup();
        await actions.send_submessage(30, '{"type":"vote","key":"canned,0","vote":1}');
        expect(requests_of(fetch_mock)).toMatchObject([
            {method: "POST", path: "/submessage", params: {message_id: "30"}},
        ]);
    });
});

describe("toggle_reaction", () => {
    const tada = {emoji_name: "tada", emoji_code: "1f389", reaction_type: "unicode_emoji"} as const;

    function reaction_state(): AppState {
        return make_app_state({
            messages: {
                30: make_channel_message({id: 30, reactions: [{...tada, user_id: 8}]}),
                40.01: make_channel_message({id: 40.01, is_local_echo: true}),
            },
        });
    }

    it("adds and removes the current user's reaction", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const {state, actions} = setup(reaction_state());
        const adding = actions.toggle_reaction(30, tada);
        expect(state.messages[30]?.reactions).toEqual([
            {...tada, user_id: 8},
            {...tada, user_id: 11},
        ]);
        // A second click while the first is pending is ignored.
        await actions.toggle_reaction(30, tada);
        await adding;
        await actions.toggle_reaction(30, tada);
        expect(state.messages[30]?.reactions).toEqual([{...tada, user_id: 8}]);
        expect(requests_of(fetch_mock).map((request) => request.method)).toEqual([
            "POST",
            "DELETE",
        ]);
    });

    it("keeps the change when the server already had it", async () => {
        stub_fetch_sequence([error_reply("REACTION_ALREADY_EXISTS")]);
        const {state, actions} = setup(reaction_state());
        await actions.toggle_reaction(30, tada);
        expect(state.messages[30]?.reactions).toHaveLength(2);
    });

    it("reverts the change when the request fails", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions} = setup(reaction_state());
        await expect(actions.toggle_reaction(30, tada)).rejects.toThrow();
        expect(state.messages[30]?.reactions).toEqual([{...tada, user_id: 8}]);
    });

    it("keeps the change while it retries a server error", async () => {
        vi.useFakeTimers();
        const fetch_mock = stub_fetch_sequence([error_reply("BAD_RESPONSE", 502), success()]);
        const {state, actions} = setup(reaction_state());
        const adding = actions.toggle_reaction(30, tada);
        await vi.advanceTimersByTimeAsync(5000);
        await adding;
        expect(state.messages[30]?.reactions).toHaveLength(2);
        expect(fetch_mock).toHaveBeenCalledTimes(2);
    });

    it("leaves the change when the client stops", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions, controller} = setup(reaction_state());
        const adding = actions.toggle_reaction(30, tada);
        controller.abort();
        await adding;
        expect(state.messages[30]?.reactions).toHaveLength(2);
    });

    it("ignores unknown and unconfirmed messages", async () => {
        const fetch_mock = stub_fetch_sequence([]);
        const {actions} = setup(reaction_state());
        await actions.toggle_reaction(99, tada);
        await actions.toggle_reaction(40.01, tada);
        expect(fetch_mock).not.toHaveBeenCalled();
    });
});

describe("toggle_starred", () => {
    function star_state(): AppState {
        return make_app_state({
            messages: {
                30: make_channel_message({id: 30}),
                40.01: make_channel_message({id: 40.01, is_local_echo: true}),
            },
        });
    }

    it("stars and unstars a message at once", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const {state, actions} = setup(star_state());
        const starring = actions.toggle_starred(30);
        expect(state.messages[30]?.is_starred).toBe(true);
        await starring;
        await actions.toggle_starred(30);
        expect(state.messages[30]?.is_starred).toBe(false);
        expect(requests_of(fetch_mock).map((request) => request.params)).toEqual([
            {messages: "[30]", op: "add", flag: "starred"},
            {messages: "[30]", op: "remove", flag: "starred"},
        ]);
    });

    it("marks an unread message as read when starring it", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const {state, actions} = setup(
            make_app_state({
                messages: {30: make_channel_message({id: 30, is_read: false})},
                unread_message_ids: {30: true},
                unread_channel_messages: {30: {stream_id: 9, topic: "lunch"}},
            }),
        );
        await actions.toggle_starred(30);
        expect(state.unread_message_ids[30]).toBeUndefined();
        await vi.waitFor(() => {
            expect(requests_of(fetch_mock).map((request) => request.params)).toContainEqual({
                messages: "[30]",
                op: "add",
                flag: "read",
            });
        });
    });

    it("reverts the star when the request fails", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions} = setup(star_state());
        await expect(actions.toggle_starred(30)).rejects.toThrow();
        expect(state.messages[30]?.is_starred).toBe(false);
    });

    it("ignores unknown and unconfirmed messages", async () => {
        const fetch_mock = stub_fetch_sequence([]);
        const {actions} = setup(star_state());
        await actions.toggle_starred(99);
        await actions.toggle_starred(40.01);
        expect(fetch_mock).not.toHaveBeenCalled();
    });
});

describe("toggle_hide_link_previews", () => {
    function previews_state(): AppState {
        return make_app_state({
            messages: {
                30: make_channel_message({id: 30}),
                40.01: make_channel_message({id: 40.01, is_local_echo: true}),
            },
        });
    }

    it("hides and shows a message's link previews at once", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const {state, actions} = setup(previews_state());
        const hiding = actions.toggle_hide_link_previews(30);
        expect(state.messages[30]?.hide_link_previews).toBe(true);
        await hiding;
        await actions.toggle_hide_link_previews(30);
        expect(state.messages[30]?.hide_link_previews).toBe(false);
        expect(requests_of(fetch_mock).map((request) => request.params)).toEqual([
            {messages: "[30]", op: "add", flag: "hide_link_previews"},
            {messages: "[30]", op: "remove", flag: "hide_link_previews"},
        ]);
    });

    it("shows the previews again when the request fails", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions} = setup(previews_state());
        await expect(actions.toggle_hide_link_previews(30)).rejects.toThrow();
        expect(state.messages[30]?.hide_link_previews).toBe(false);
    });

    it("ignores unknown and unconfirmed messages", async () => {
        const fetch_mock = stub_fetch_sequence([]);
        const {actions} = setup(previews_state());
        await actions.toggle_hide_link_previews(99);
        await actions.toggle_hide_link_previews(40.01);
        expect(fetch_mock).not.toHaveBeenCalled();
    });
});
describe("set_collapsed", () => {
    function collapse_state(): AppState {
        return make_app_state({
            messages: {
                30: make_channel_message({id: 30}),
                40.01: make_channel_message({id: 40.01, is_local_echo: true}),
            },
        });
    }

    it("collapses and uncollapses a message at once", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const {state, actions} = setup(collapse_state());
        const collapsing = actions.set_collapsed(30, true);
        expect(state.messages[30]?.is_collapsed).toBe(true);
        await collapsing;
        const uncollapsing = actions.set_collapsed(30, false);
        expect(state.messages[30]?.is_collapsed).toBe(false);
        await uncollapsing;
        expect(requests_of(fetch_mock).map((request) => request.params)).toEqual([
            {messages: "[30]", op: "add", flag: "collapsed"},
            {messages: "[30]", op: "remove", flag: "collapsed"},
        ]);
    });

    it("puts the message back when the request fails", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions} = setup(collapse_state());
        await expect(actions.set_collapsed(30, true)).rejects.toThrow();
        expect(state.messages[30]?.is_collapsed).toBe(false);
    });

    it("ignores unknown, unconfirmed and unchanged messages", async () => {
        const fetch_mock = stub_fetch_sequence([]);
        const {actions} = setup(collapse_state());
        await actions.set_collapsed(99, true);
        await actions.set_collapsed(40.01, true);
        await actions.set_collapsed(30, false);
        expect(fetch_mock).not.toHaveBeenCalled();
    });
});

describe("message edits, moves and deletes", () => {
    it("fetches a message's Markdown", async () => {
        stub_fetch_sequence([success({raw_content: "Hello *there*"})]);
        const {actions} = setup();
        expect(await actions.get_raw_content(30)).toBe("Hello *there*");
    });

    it("fetches the Markdown of several messages", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({raw_content: "Hello"}),
            success({messages: [{id: 30, content: "Hello"}]}),
        ]);
        const {actions} = setup();
        expect(await actions.get_raw_contents([30])).toEqual(new Map([[30, "Hello"]]));
        expect(await actions.get_raw_contents([30, 99])).toEqual(new Map([[30, "Hello"]]));
        expect(request_url(fetch_mock.mock.calls[1]![0])).toContain("message_ids=%5B30%2C99%5D");
    });

    it("fetches who has read a message", async () => {
        const fetch_mock = stub_fetch_sequence([success({user_ids: [8, 12]})]);
        const {actions} = setup();
        expect(await actions.get_read_receipts(30)).toEqual([8, 12]);
        const input = fetch_mock.mock.calls[0]![0];
        const url = input instanceof Request ? input.url : input.toString();
        expect(url).toContain("/json/messages/30/read_receipts");
    });

    it("asks for a message's place and history, and for a file's thumbnail", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({message: server_stream_message({id: 30})}),
            success({message_history: []}),
            success({has_thumbnail: true}),
        ]);
        const {actions} = setup();
        expect(await actions.get_message_location(30)).toMatchObject({
            type: "stream",
            stream_id: 9,
            topic: "lunch",
        });
        expect(await actions.get_message_history(30)).toEqual([]);
        expect(await actions.has_thumbnail("2/ab/cat.png")).toBe(true);
        expect(requests_of(fetch_mock)).toEqual([
            {method: "GET", path: "/messages/30", params: {allow_empty_topic_name: "true"}},
            {method: "GET", path: "/messages/30/history", params: {allow_empty_topic_name: "true"}},
            {method: "GET", path: "/thumbnail/status/2/ab/cat.png", params: {}},
        ]);
    });

    it("asks the server to summarize a topic", async () => {
        const fetch_mock = stub_fetch_sequence([success({summary: "<p>Tacos</p>"})]);
        const {actions} = setup();
        expect(await actions.get_topic_summary(9, "lunch")).toBe("<p>Tacos</p>");
        const input = fetch_mock.mock.calls[0]![0];
        const url = new URL(input instanceof Request ? input.url : input, "http://localhost");
        expect(url.pathname).toBe("/json/messages/summary");
        expect(JSON.parse(url.searchParams.get("narrow")!)).toMatchObject([
            {operator: "channel", operand: 9},
            {operator: "topic", operand: "lunch"},
        ]);
    });

    it("edits and deletes a message", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const state = make_app_state({messages: {30: make_channel_message({id: 30})}});
        const {actions} = setup(state);
        // Only the server renders a widget.
        const on_echo = vi.fn();
        await actions.edit_message(30, "/poll Lunch?", {on_echo});
        expect(on_echo).not.toHaveBeenCalled();
        // The server's event shows the edit.
        expect(state.messages[30]?.content).toBe("<p>Hello</p>");
        expect(state.messages[30]?.pending_edit).toBeUndefined();
        await actions.delete_message(30);
        expect(requests_of(fetch_mock)).toEqual([
            {method: "PATCH", path: "/messages/30", params: {content: "/poll Lunch?"}},
            {method: "DELETE", path: "/messages/30", params: {}},
        ]);
    });

    // A feed of the topic "lunch", with an unread, starred message 31
    // that mentions the user.
    function lunch_state(): AppState {
        const state = make_app_state({
            messages: {
                30: make_channel_message({id: 30, is_read: true}),
                31: make_channel_message({id: 31, is_read: false, is_starred: true}),
            },
            topics: {
                9: [
                    {topic: "lunch", max_message_id: 31},
                    {topic: "dinner", max_message_id: 20},
                ],
            },
        });
        for (const key of ["topic:9:lunch", "channel:9"]) {
            state.narrows[key] = {
                message_ids: [30, 31],
                found_oldest: false,
                found_newest: true,
                loading: false,
                failed: false,
            };
        }
        state.starred_message_ids = {31: true};
        state.starred_message_count = 1;
        state.user_topics = make_user_topics({9: {lunch: "followed"}});
        add_unread(state, 31, {stream_id: 9, topic: "lunch"});
        set_unread_mention(state, 31, true);
        return state;
    }

    it("removes a deleted message at once, and puts it back if the server refuses", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions} = setup(lunch_state());
        const before = structuredClone(state);
        const deleting = actions.delete_message(31);
        expect(state.messages[31]).toBeUndefined();
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([30]);
        expect(state.unread_message_ids).toEqual({});
        expect(state.starred_message_count).toBe(0);
        await expect(deleting).rejects.toThrow();
        expect(state).toEqual(before);
    });

    it("lists a direct message conversation only while it has messages", async () => {
        const make_state = (): AppState =>
            make_app_state({
                messages: {30: make_direct_message({id: 30})},
                recent_dm_conversations: {"8": 30},
            });
        const older = {...server_private_message({id: 12}), flags: ["read"]};
        const found = (messages: unknown[]): [number, unknown] =>
            success({messages, found_oldest: false, found_newest: true});
        let fetch_mock = stub_fetch_sequence([success(), found([older])]);
        let {state, actions} = setup(make_state());
        const deleting = actions.delete_message(30);
        expect(state.recent_dm_conversations).toEqual({});
        await deleting;
        expect(state.recent_dm_conversations).toEqual({"8": 12});
        expect(requests_of(fetch_mock)[1]).toMatchObject({
            method: "GET",
            path: "/messages",
            params: {anchor: "newest", num_before: "1"},
        });

        fetch_mock = stub_fetch_sequence([success(), found([])]);
        ({state, actions} = setup(make_state()));
        await actions.delete_message(30);
        expect(fetch_mock).toHaveBeenCalledTimes(2);
        expect(state.recent_dm_conversations).toEqual({});

        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        ({state, actions} = setup(make_state()));
        await expect(actions.delete_message(30)).rejects.toThrow();
        expect(state.recent_dm_conversations).toEqual({"8": 30});
    });

    it("never shows a one-time notice again once it is read", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const state = make_app_state({one_time_notices: {intro_resolve_topic: true}});
        const {actions} = setup(state);
        await actions.mark_one_time_notice_as_read("intro_resolve_topic");
        expect(state.one_time_notices).toEqual({});
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/users/me/onboarding_steps",
                params: {onboarding_step: "intro_resolve_topic"},
            },
        ]);
    });

    it("sends the hash of the content that an edit replaces", async () => {
        vi.stubGlobal("isSecureContext", true);
        const upload = {id: 7, name: "a.txt", path_id: "2/a.txt"};
        const fetch_mock = stub_fetch_sequence([success({detached_uploads: [upload]})]);
        const {actions} = setup();
        expect(await actions.edit_message(30, "New", {prev_content: "Old"})).toEqual([upload]);
        expect(requests_of(fetch_mock)).toMatchObject([
            {
                params: {
                    content: "New",
                    prev_content_sha256:
                        "bca97160f4e1211fe659338d0a9705a7dff8aa3ea2e1be1cc1958100a33962c2",
                },
            },
        ]);
    });

    it("resolves a topic at once, with the view that follows it", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const {state, actions} = setup(lunch_state());
        const on_moved = vi.fn();
        const stop = on_messages_moved(on_moved);
        const resolving = actions.toggle_resolve_topic(30, "lunch");
        expect(on_moved.mock.calls).toEqual([
            [
                {
                    message_ids: [30, 31],
                    from: {stream_id: 9, topic: "lunch"},
                    to: {stream_id: 9, topic: "✔ lunch"},
                    propagate_mode: "change_all",
                },
            ],
        ]);
        expect(state.messages[31]).toMatchObject({topic: "✔ lunch"});
        expect(state.narrows["topic:9:✔ lunch"]).toMatchObject({
            message_ids: [30, 31],
            found_newest: true,
        });
        expect(state.narrows["channel:9"]?.message_ids).toEqual([30, 31]);
        expect(state.topics[9]?.map(({topic}) => topic)).toEqual(["✔ lunch", "dinner"]);
        expect(state.unread_topic_counts[9]).toEqual({"✔ lunch": 1});
        expect(state.user_topics[9]).toEqual(make_user_topics({9: {"✔ lunch": "followed"}})[9]);
        await resolving;
        expect(on_moved).toHaveBeenCalledTimes(1);
        expect(fetch_mock).toHaveBeenCalledTimes(1);
        stop();
    });

    it("leaves it to the server to shorten the name of a resolved topic", async () => {
        stub_fetch_sequence([success()]);
        const {state, actions} = setup(lunch_state());
        state.realm.max_topic_length = "✔ lunch".length - 1;
        await actions.toggle_resolve_topic(30, "lunch");
        expect(state.messages[31]).toMatchObject({topic: "lunch"});
        expect(state.user_topics[9]).toEqual(make_user_topics({9: {lunch: "followed"}})[9]);
    });

    const rename = {
        topic: "brunch",
        stream_id: undefined,
        propagate_mode: "change_all",
        send_notification_to_old_thread: false,
        send_notification_to_new_thread: false,
    } as const;

    it("renames a topic at once, and undoes it if the server refuses", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions} = setup(lunch_state());
        state.realm.realm_move_messages_within_stream_limit_seconds = null;
        const before = structuredClone(state);
        const moved_to: string[] = [];
        const stop = on_messages_moved((move) => {
            moved_to.push(move.to.topic);
        });
        const on_echo = vi.fn();
        const renaming = actions.move_messages(30, rename, {on_echo});
        expect(on_echo).toHaveBeenCalledTimes(1);
        expect(state.messages[30]).toMatchObject({topic: "brunch"});
        // A message that comes before the server refuses.
        apply_events(state, [
            {
                id: 1,
                type: "message",
                message: server_message_schema.parse(
                    server_stream_message({id: 40, subject: "lunch"}),
                ),
                flags: ["read"],
            },
        ]);
        await expect(renaming).rejects.toThrow();
        expect(state.messages[30]).toEqual(before.messages[30]);
        expect(state.messages[31]).toEqual(before.messages[31]);
        expect(state.narrows["topic:9:brunch"]).toBeUndefined();
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([30, 31, 40]);
        expect(state.unread_channel_messages).toEqual(before.unread_channel_messages);
        expect(state.user_topics).toEqual(before.user_topics);
        // The view goes back too.
        expect(moved_to).toEqual(["brunch", "lunch"]);
        stop();
    });

    it("leaves a rename to the server where it may do something else", async () => {
        const refuse = error_reply("BAD_REQUEST");
        stub_fetch_sequence([refuse, refuse, refuse]);
        const {state, actions} = setup(lunch_state());
        const on_echo = vi.fn();
        // Some of the messages may be too old to move.
        await expect(actions.move_messages(30, rename, {on_echo})).rejects.toThrow();
        state.realm.realm_move_messages_within_stream_limit_seconds = null;
        // The topic joins another one.
        await expect(
            actions.move_messages(30, {...rename, topic: "Dinner"}, {on_echo}),
        ).rejects.toThrow();
        // The caller waits.
        await expect(actions.move_messages(30, rename)).rejects.toThrow();
        expect(on_echo).not.toHaveBeenCalled();
    });

    it("sends a rename it cannot show at once", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const {state, actions} = setup(lunch_state());
        state.realm.realm_move_messages_within_stream_limit_seconds = null;
        const on_echo = vi.fn();
        // The topic joins another one.
        await actions.move_messages(30, {...rename, topic: "dinner"}, {on_echo});
        expect(requests_of(fetch_mock)).toMatchObject([
            {method: "PATCH", path: "/messages/30", params: {topic: "dinner"}},
        ]);
        expect(on_echo).not.toHaveBeenCalled();
        expect(state.messages[30]).toMatchObject({topic: "lunch"});
    });

    describe("local echo of an edit", () => {
        it("shows the edit at once, saving until the server confirms it", async () => {
            stub_fetch_sequence([success()]);
            const state = make_app_state({messages: {30: make_channel_message({id: 30})}});
            const {actions} = setup(state);
            const on_echo = vi.fn();
            const saved = actions.edit_message(30, "Edited *now*", {on_echo});
            expect(on_echo).toHaveBeenCalledOnce();
            expect(state.messages[30]).toMatchObject({
                content: "<p>Edited <em>now</em></p>",
                pending_edit: {content: "<p>Hello</p>"},
            });
            await saved;
            expect(state.messages[30]?.content).toBe("<p>Edited <em>now</em></p>");
            expect(state.messages[30]?.pending_edit).toBeUndefined();
        });

        it("shows the old content again when the edit fails", async () => {
            stub_fetch_sequence([error_reply("BAD_REQUEST")]);
            const state = make_app_state({
                messages: {30: make_channel_message({id: 30, content: "<p>Old</p>"})},
            });
            const {actions} = setup(state);
            const saved = actions.edit_message(30, "New");
            expect(state.messages[30]?.content).toBe("<p>New</p>");
            await expect(saved).rejects.toThrow();
            expect(state.messages[30]?.content).toBe("<p>Old</p>");
            expect(state.messages[30]?.pending_edit).toBeUndefined();
        });

        it("keeps the server's rendering, which ends the echo", async () => {
            stub_fetch_sequence([new Error("offline")]);
            const state = make_app_state({messages: {30: make_channel_message({id: 30})}});
            const {actions} = setup(state);
            const saved = actions.edit_message(30, "New");
            apply_events(state, [
                {
                    id: 1,
                    type: "update_message",
                    edit_timestamp: 1_764_600_000,
                    message_id: 30,
                    message_ids: [30],
                    flags: [],
                    rendering_only: false,
                    rendered_content: "<p>From the server</p>",
                },
            ]);
            expect(state.messages[30]?.pending_edit).toBeUndefined();
            await expect(saved).rejects.toThrow();
            expect(state.messages[30]?.content).toBe("<p>From the server</p>");
        });
    });

    it("moves messages, sending the channel only when it changes", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const {actions} = setup(
            make_app_state({messages: {30: make_channel_message({id: 30, stream_id: 9})}}),
        );
        const move = {
            topic: "dinner",
            propagate_mode: "change_all",
            send_notification_to_old_thread: false,
            send_notification_to_new_thread: true,
        } as const;
        await actions.move_messages(30, {...move, stream_id: 9});
        await actions.move_messages(30, {...move, stream_id: 10});
        const notifications = {
            send_notification_to_old_thread: "false",
            send_notification_to_new_thread: "true",
        };
        expect(requests_of(fetch_mock).map((request) => request.params)).toEqual([
            {topic: "dinner", propagate_mode: "change_all", ...notifications},
            {topic: "dinner", stream_id: "10", propagate_mode: "change_all", ...notifications},
        ]);
    });

    it("marks a narrow as unread from a message, in batches", async () => {
        const batch = (
            last_processed_id: number | null,
            found_newest: boolean,
        ): [number, unknown] =>
            success({
                processed_count: 1000,
                updated_count: 10,
                first_processed_id: 30,
                last_processed_id,
                found_oldest: false,
                found_newest,
                ignored_because_not_subscribed_channels: [],
            });
        const fetch_mock = stub_fetch_sequence([batch(1029, false), batch(2029, true)]);
        const {actions} = setup();
        await actions.mark_as_unread_from({kind: "channel", channel_id: 9}, 30);
        expect(
            requests_of(fetch_mock).map(({params}) => [
                params["anchor"],
                params["include_anchor"],
                params["num_after"],
            ]),
        ).toEqual([
            ["30", "true", "999"],
            ["1029", "false", "1000"],
        ]);
        expect(requests_of(fetch_mock)[0]?.params).toMatchObject({
            narrow: '[{"operator":"channel","operand":9}]',
            op: "remove",
            flag: "read",
        });

        const empty_fetch = stub_fetch_sequence([batch(null, false)]);
        await actions.mark_as_unread_from({kind: "channel", channel_id: 9}, 30);
        expect(empty_fetch).toHaveBeenCalledTimes(1);
    });

    describe("marking loaded messages as unread", () => {
        const feed: Narrow = {kind: "combined_feed"};

        function read_state(): AppState {
            return make_app_state({
                messages: {
                    30: make_channel_message({id: 30, topic: "lunch"}),
                    31: make_direct_message({id: 31}),
                    32: make_channel_message({id: 32, topic: "lunch", is_mentioned: true}),
                    33: make_channel_message({id: 33, stream_id: 77}),
                },
                narrows: {
                    combined_feed: make_narrow_messages({
                        message_ids: [30, 31, 32, 33],
                        found_newest: true,
                    }),
                },
            });
        }

        it("shows them at once, and sends their ids", async () => {
            const {state, actions} = setup(read_state());
            const fetch_mock = stub_fetch_sequence([success()]);
            const marking = actions.mark_as_unread_from(feed, 31);
            expect(Object.keys(state.unread_message_ids)).toEqual(["31", "32"]);
            expect(state.unread_mention_ids[32]).toBe(true);
            // The user is not subscribed to the last one's channel.
            flush();
            expect(hotkey_feedback(state).current()?.title).toBe("Skipped unsubscribed channels");
            await marking;
            expect(requests_of(fetch_mock)).toEqual([
                {
                    method: "POST",
                    path: "/messages/flags",
                    params: {messages: "[31,32]", op: "remove", flag: "read"},
                },
            ]);
            expect(Object.keys(state.unread_message_ids)).toEqual(["31", "32"]);
        });

        it("makes messages unread again that are not loaded", async () => {
            const {state, actions} = setup(read_state());
            const fetch_mock = stub_fetch_sequence([success()]);
            const place = {stream_id: 9, topic: "dinner"};
            const undoing = actions.undo_mark_as_read([
                {id: 20, entry: {place, is_mentioned: true}},
                {id: 21, entry: {place: {conversation: "8"}, is_mentioned: false}},
            ]);
            expect(state.unread_channel_messages[20]).toEqual(place);
            expect(state.unread_direct_messages[21]).toBe("8");
            expect(Object.keys(state.unread_mention_ids)).toEqual(["20"]);
            await undoing;
            expect(requests_of(fetch_mock)[0]?.params).toEqual({
                messages: "[20,21]",
                op: "remove",
                flag: "read",
            });
        });

        it("undoes marking as read before the client hears of that", async () => {
            const {state, actions} = setup(read_state());
            const entry = {place: {conversation: "8"}, is_mentioned: false};
            add_unread(state, 21, entry.place);
            const fetch_mock = stub_fetch_sequence([success()]);
            await actions.undo_mark_as_read([{id: 21, entry}]);
            expect(requests_of(fetch_mock)[0]?.params).toMatchObject({
                messages: "[21]",
                op: "remove",
            });
        });

        it("drops an undo that waits when the user marks the view as read again", async () => {
            const {state, actions} = setup(read_state());
            const answers: ((response: Response) => void)[] = [];
            const fetch_mock = vi.fn<typeof fetch>(
                async () =>
                    new Promise((resolve) => {
                        answers.push(resolve);
                    }),
            );
            vi.stubGlobal("fetch", fetch_mock);
            const entry = {place: {conversation: "8"}, is_mentioned: false};
            const undoing = actions.undo_mark_as_read([{id: 21, entry}]);
            await vi.waitFor(() => {
                expect(answers).toHaveLength(1);
            });
            const marking = actions.mark_narrow_as_read({kind: "dm", user_ids: [8]});
            expect(state.unread_message_ids).toEqual({});
            await Promise.resolve();
            // The second request waits for the first.
            expect(answers).toHaveLength(1);
            answers[0]!(
                success_response({
                    messages: [21],
                    ignored_because_not_subscribed_channels: [],
                }),
            );
            await undoing;
            await vi.waitFor(() => {
                expect(answers).toHaveLength(2);
            });
            answers[1]!(
                success_response({
                    processed_count: 1,
                    updated_count: 1,
                    first_processed_id: 21,
                    last_processed_id: 21,
                    found_oldest: true,
                    found_newest: true,
                }),
            );
            await marking;
            expect(requests_of(fetch_mock)[1]?.path).toBe("/messages/flags/narrow");
            expect(state.unread_message_ids).toEqual({});
        });

        it("leaves the messages of channels the user has left as read", async () => {
            const {state, actions} = setup(read_state());
            const fetch_mock = stub_fetch_sequence([]);
            const entry = {place: {stream_id: 77, topic: "lunch"}, is_mentioned: false};
            await actions.undo_mark_as_read([{id: 21, entry}]);
            expect(state.unread_message_ids).toEqual({});
            expect(fetch_mock).not.toHaveBeenCalled();
        });

        it("makes them read again when the server refuses", async () => {
            const {state, actions} = setup(read_state());
            stub_fetch_sequence([[400, {result: "error", msg: "No.", code: "BAD_REQUEST"}]]);
            await expect(actions.mark_as_unread_from(feed, 32)).rejects.toThrow();
            expect(state.unread_message_ids).toEqual({});
        });

        it("keeps what changed again before the server answers", async () => {
            const {state, actions} = setup(read_state());
            const answers: ((response: Response) => void)[] = [];
            const fetch_mock = vi.fn<typeof fetch>(
                async () =>
                    new Promise((resolve) => {
                        answers.push(resolve);
                    }),
            );
            vi.stubGlobal("fetch", fetch_mock);
            async function wait_for_request(): Promise<void> {
                await vi.waitFor(() => {
                    expect(answers).toHaveLength(1);
                });
            }
            async function answer([status, body]: [number, unknown]): Promise<void> {
                await wait_for_request();
                answers.shift()!(Response.json(body, {status}));
            }

            const refused = expect(actions.mark_as_unread_from(feed, 31)).rejects.toThrow();
            await wait_for_request();
            const reading = actions.mark_as_read([32]);
            await answer(error_reply("BAD_REQUEST"));
            await refused;
            await answer(success());
            await reading;
            expect(state.unread_message_ids).toEqual({});

            add_unread(state, 31, {conversation: "8"});
            add_unread(state, 32, {stream_id: 9, topic: "lunch"});
            const reading_both = actions.mark_as_read([31, 32]);
            await wait_for_request();
            const marking = actions.mark_as_unread_from(feed, 32);
            await answer(success());
            await answer(success());
            await Promise.all([reading_both, marking]);
            expect(Object.keys(state.unread_message_ids)).toEqual(["32"]);
            expect(
                requests_of(fetch_mock).map(({params}) => [params["op"], params["messages"]]),
            ).toEqual([
                ["remove", "[31,32]"],
                ["add", "[32]"],
                ["add", "[31,32]"],
                ["remove", "[32]"],
            ]);
        });

        it("has nothing to send for messages it cannot mark", async () => {
            const state = read_state();
            // One the client does not know, and one in a channel the
            // user is not subscribed to.
            delete state.messages[32];
            const {actions} = setup(state);
            const fetch_mock = stub_fetch_sequence([]);
            await actions.mark_as_unread_from(feed, 32);
            expect(state.unread_message_ids).toEqual({});
            expect(fetch_mock).not.toHaveBeenCalled();
        });

        it("tries again after losing the connection", async () => {
            vi.useFakeTimers();
            const {state, actions} = setup(read_state());
            const fetch_mock = stub_fetch_sequence([
                new TypeError("Failed to fetch"),
                error_reply("INTERNAL_SERVER_ERROR", 500),
                success(),
            ]);
            const marking = actions.mark_as_unread_from(feed, 31);
            const starred = {
                id: 1,
                type: "update_message_flags",
                op: "add",
                flag: "starred",
                messages: [31],
                all: false,
            } as const;
            // Only news about reading may be out of date.
            expect(actions.without_outdated_read_flags([{...starred, messages: [31]}])).toEqual([
                starred,
            ]);
            await vi.runAllTimersAsync();
            await marking;
            expect(fetch_mock).toHaveBeenCalledTimes(3);
            expect(Object.keys(state.unread_message_ids)).toEqual(["31", "32"]);
            vi.useRealTimers();
        });

        it("waits for the network, and for what was read before", async () => {
            vi.useFakeTimers();
            const {state, actions} = setup(read_state());
            add_unread(state, 30, {stream_id: 9, topic: "lunch"});
            const fetch_mock = vi
                .fn<typeof fetch>()
                .mockRejectedValueOnce(new TypeError("Failed to fetch"))
                .mockImplementation(async () => {
                    await Promise.resolve();
                    return Response.json(success()[1]);
                });
            vi.stubGlobal("fetch", fetch_mock);
            const reading = actions.mark_as_read([30]);
            const marking = actions.mark_as_unread_from(feed, 31);
            // The server's news of the change before is out of date.
            expect(
                actions.without_outdated_read_flags([
                    {
                        id: 1,
                        type: "update_message_flags",
                        op: "add",
                        flag: "read",
                        messages: [29, 31],
                        all: false,
                    },
                ]),
            ).toMatchObject([{messages: [29]}]);
            const reloaded = make_app_state();
            actions.carry_over(reloaded);
            expect(Object.keys(reloaded.unread_message_ids)).toEqual(["31", "32"]);
            // Read again before the server knew.
            const reading_again = actions.mark_as_read([32]);
            await vi.advanceTimersByTimeAsync(5000);
            await Promise.all([reading, marking, reading_again]);
            expect(
                requests_of(fetch_mock).map(({params}) => [params["op"], params["messages"]]),
            ).toEqual([
                ["add", "[30,32]"],
                ["add", "[30,32]"],
                ["remove", "[31]"],
            ]);
            expect(Object.keys(state.unread_message_ids)).toEqual(["31"]);
            vi.useRealTimers();
        });

        it("asks the server where there may be more", async () => {
            const state = read_state();
            state.narrows["combined_feed"]!.found_newest = false;
            const {actions} = setup(state);
            const fetch_mock = stub_fetch_sequence([
                success({
                    processed_count: 1,
                    updated_count: 1,
                    first_processed_id: 30,
                    last_processed_id: 30,
                    found_oldest: false,
                    found_newest: true,
                }),
            ]);
            await actions.mark_as_unread_from(feed, 30);
            expect(requests_of(fetch_mock)[0]?.path).toBe("/messages/flags/narrow");
        });
    });

    it("shows the progress of marking many messages", async () => {
        const batch = (found_newest: boolean): [number, unknown] =>
            success({
                processed_count: 1000,
                updated_count: 10,
                first_processed_id: 30,
                last_processed_id: 1029,
                found_oldest: false,
                found_newest,
            });
        const {state, actions} = setup();
        const feedback = hotkey_feedback(state);
        const shown = vi.spyOn(feedback, "show");
        stub_fetch_sequence([batch(false), batch(false), batch(true)]);
        await actions.mark_as_unread_from({kind: "combined_feed"}, 30);
        expect(shown.mock.calls.map(([notice]) => notice)).toEqual([
            {text: "Working… 10 messages marked as unread so far.", in_progress: true},
            {text: "Working… 20 messages marked as unread so far.", in_progress: true},
            {kind: "done", text: "Done! 30 messages marked as unread."},
        ]);

        shown.mockClear();
        stub_fetch_sequence([batch(false), batch(true)]);
        await actions.mark_all_as_read("all_messages");
        expect(shown.mock.calls.map(([notice]) => notice.text)).toEqual([
            "Working… 10 messages marked as read so far.",
            "Done! 20 messages marked as read.",
        ]);

        // A failure takes the notice away, and may have left older
        // messages unread.
        state.old_unreads_missing = true;
        stub_fetch_sequence([batch(false), [400, {result: "error", msg: "", code: "BAD_REQUEST"}]]);
        await expect(actions.mark_all_as_read("all_messages")).rejects.toThrow();
        flush();
        expect(feedback.current()).toBeUndefined();
        expect(state.old_unreads_missing).toBe(true);

        // A single batch needs none.
        shown.mockClear();
        stub_fetch_sequence([batch(true)]);
        await actions.mark_all_as_read("all_messages");
        flush();
        expect(state.old_unreads_missing).toBe(false);
        expect(shown).not.toHaveBeenCalled();
    });

    it("goes on marking messages after the server's short failures", async () => {
        vi.useFakeTimers();
        const done = success({
            processed_count: 1,
            updated_count: 1,
            first_processed_id: 30,
            last_processed_id: 30,
            found_oldest: true,
            found_newest: true,
        });
        const failure = error_reply("INTERNAL_SERVER_ERROR", 500);
        const {actions} = setup();
        const recovering = stub_fetch_sequence([
            failure,
            error_reply("RATE_LIMIT_HIT", 429),
            failure,
            done,
        ]);
        const marking = actions.mark_as_unread_from({kind: "combined_feed"}, 30);
        await vi.runAllTimersAsync();
        await marking;
        expect(recovering).toHaveBeenCalledTimes(4);

        const failing = stub_fetch_sequence(Array.from({length: 6}, () => failure));
        const rejection = expect(
            actions.mark_as_unread_from({kind: "combined_feed"}, 30),
        ).rejects.toThrow();
        await vi.runAllTimersAsync();
        await rejection;
        expect(failing).toHaveBeenCalledTimes(6);
        vi.useRealTimers();
    });

    it("names the channels whose messages stay read", async () => {
        const batch = (channel_ids: number[], found_newest: boolean): [number, unknown] =>
            success({
                processed_count: 1000,
                updated_count: 10,
                first_processed_id: 30,
                last_processed_id: 1029,
                found_oldest: false,
                found_newest,
                ignored_because_not_subscribed_channels: channel_ids,
            });
        const {state, actions} = setup();
        state.unsubscribed_channels[20] = make_channel_info({stream_id: 20, name: "design"});
        const feedback = hotkey_feedback(state);
        const skipped = {
            title: "Skipped unsubscribed channels",
            text: "Messages in unsubscribed channels (#design) were not marked as unread.",
        };

        stub_fetch_sequence([batch([20], false), batch([20], true)]);
        await actions.mark_as_unread_from({kind: "combined_feed"}, 30);
        flush();
        expect(feedback.current()).toEqual(skipped);

        feedback.hide();
        stub_fetch_sequence([batch([20], true)]);
        await actions.mark_narrow_as_unread({kind: "channel", channel_id: 9});
        flush();
        expect(feedback.current()).toEqual(skipped);

        feedback.hide();
        stub_fetch_sequence([batch([], true)]);
        await actions.mark_as_unread_from({kind: "combined_feed"}, 30);
        flush();
        expect(feedback.current()).toBeUndefined();
    });
});

describe("topic actions", () => {
    it("finds the newest message of a topic on the server", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([31]), messages_reply([])]);
        const {actions} = setup();
        expect(await actions.get_topic_message_id(9, "lunch")).toBe(31);
        expect(requests_of(fetch_mock)[0]).toMatchObject({
            method: "GET",
            path: "/messages",
            params: {
                narrow: JSON.stringify([
                    {operator: "channel", operand: 9},
                    {operator: "topic", operand: "lunch"},
                ]),
                anchor: "newest",
                include_anchor: "true",
                num_before: "1",
                num_after: "0",
            },
        });
        expect(await actions.get_topic_message_id(9, "empty")).toBeUndefined();
    });

    it("asks the server where a message is among its topic's messages", async () => {
        const fetch_mock = stub_fetch_sequence([
            messages_reply([30, 31]),
            messages_reply([29, 30]),
            messages_reply([29, 30, 31]),
        ]);
        const {actions} = setup();
        expect(await actions.get_topic_placement(9, "lunch", 30)).toEqual({
            is_oldest: true,
            is_newest: false,
        });
        expect(await actions.get_topic_placement(9, "lunch", 30)).toEqual({
            is_oldest: false,
            is_newest: true,
        });
        expect(await actions.get_topic_placement(9, "lunch", 30)).toEqual({
            is_oldest: false,
            is_newest: false,
        });
        expect(requests_of(fetch_mock)[0]).toMatchObject({
            params: {anchor: "30", num_before: "1", num_after: "1"},
        });
    });

    it("fetches the topic names of a channel", async () => {
        stub_fetch_sequence([
            success({
                topics: [
                    {name: "lunch", max_id: 31},
                    {name: "", max_id: 30},
                ],
            }),
        ]);
        const {actions} = setup();
        expect(await actions.fetch_channel_topic_names(20)).toEqual(["lunch", ""]);
    });

    it("resolves and unresolves a topic, with a notice to the new topic only", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const {actions} = setup();
        await actions.toggle_resolve_topic(30, "lunch");
        await actions.toggle_resolve_topic(30, "✔ ✔ lunch");
        const notifications = {
            propagate_mode: "change_all",
            send_notification_to_old_thread: "false",
            send_notification_to_new_thread: "true",
        };
        expect(requests_of(fetch_mock)).toEqual([
            {method: "PATCH", path: "/messages/30", params: {topic: "✔ lunch", ...notifications}},
            {method: "PATCH", path: "/messages/30", params: {topic: "lunch", ...notifications}},
        ]);
    });

    it("repeats deleting a topic until the server is done, at most ten times", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({complete: false}),
            success({complete: true}),
        ]);
        const {actions} = setup();
        await actions.delete_topic(9, "lunch");
        expect(requests_of(fetch_mock)).toEqual([
            {method: "POST", path: "/streams/9/delete_topic", params: {topic_name: "lunch"}},
            {method: "POST", path: "/streams/9/delete_topic", params: {topic_name: "lunch"}},
        ]);

        const endless = stub_fetch_sequence(
            Array.from({length: 12}, () => success({complete: false})),
        );
        await actions.delete_topic(9, "lunch");
        expect(endless).toHaveBeenCalledTimes(10);
    });
});

describe("unstar_all_messages_in_topic", () => {
    it("unstars the topic's newest 1000 starred messages", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([30, 31]), success()]);
        const {actions} = setup();
        await actions.unstar_all_messages_in_topic(9, "lunch");
        const requests = requests_of(fetch_mock);
        expect(requests[0]).toMatchObject({
            method: "GET",
            path: "/messages",
            params: {
                narrow: JSON.stringify([
                    {operator: "channel", operand: 9},
                    {operator: "topic", operand: "lunch"},
                    {operator: "is", operand: "starred"},
                ]),
                anchor: "newest",
                num_before: "1000",
                num_after: "0",
                allow_empty_topic_name: "true",
            },
        });
        expect(requests[1]).toEqual({
            method: "POST",
            path: "/messages/flags",
            params: {messages: "[30,31]", op: "remove", flag: "starred"},
        });
        expect(requests).toHaveLength(2);
    });

    it("sends no flag change when no message is starred", async () => {
        const fetch_mock = stub_fetch_sequence([messages_reply([])]);
        const {actions} = setup();
        await actions.unstar_all_messages_in_topic(9, "lunch");
        expect(requests_of(fetch_mock)).toHaveLength(1);
    });
});

describe("log_out", () => {
    it("logs out", () => {
        const {actions, on_log_out} = setup();
        actions.log_out();
        expect(on_log_out).toHaveBeenCalledTimes(1);
    });
});

describe("compose requests", () => {
    it("sends typing notifications and ignores their failures", async () => {
        const fetch_mock = stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {actions} = setup();
        actions.set_typing_status({type: "direct", user_ids: [8]}, "start");
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        expect(requests_of(fetch_mock)).toEqual([
            {method: "POST", path: "/typing", params: {type: "direct", op: "start", to: "[8]"}},
        ]);
    });

    it("sends message edit typing notifications, and ignores their failure", async () => {
        const fetch_mock = stub_fetch_sequence([error_reply("BAD_REQUEST"), success()]);
        const {actions} = setup();
        actions.set_message_edit_typing_status(31, "start");
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        actions.set_message_edit_typing_status(31, "stop");
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        expect(requests_of(fetch_mock)).toEqual([
            {method: "POST", path: "/messages/31/typing", params: {op: "start"}},
            {method: "POST", path: "/messages/31/typing", params: {op: "stop"}},
        ]);
    });

    // Records the uploads, which use XMLHttpRequest.
    function stub_uploads(): {aborted: () => number; requests: () => number} {
        let requests = 0;
        let aborted = 0;
        vi.stubGlobal(
            "XMLHttpRequest",
            class extends EventTarget {
                readonly upload = new EventTarget();
                open(): void {
                    requests += 1;
                }
                setRequestHeader(): void {
                    // Headers are not under test here.
                }
                send(): void {
                    // The upload never finishes.
                }
                abort(): void {
                    aborted += 1;
                    this.dispatchEvent(new Event("abort"));
                }
            },
        );
        return {aborted: () => aborted, requests: () => requests};
    }

    it("stops uploads with their own signal or the session's", async () => {
        const counts = stub_uploads();
        const {actions, controller} = setup();
        const file = new File(["x"], "a.txt");
        const upload_controller = new AbortController();
        const first = actions.upload_file(file, {signal: upload_controller.signal});
        const second = actions.upload_file(file, {});
        expect(counts.requests()).toBe(2);
        upload_controller.abort();
        await expect(first).rejects.toMatchObject({name: "AbortError"});
        expect(counts.aborted()).toBe(1);
        controller.abort();
        await expect(second).rejects.toMatchObject({name: "AbortError"});
        expect(counts.aborted()).toBe(2);
    });

    it("changes enter_sends at once", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const {state, actions} = setup();
        state.user_settings.enter_sends = false;
        const request = actions.change_settings({enter_sends: true});
        expect(state.user_settings.enter_sends).toBe(true);
        await request;
        expect(requests_of(fetch_mock)).toEqual([
            {method: "PATCH", path: "/settings", params: {enter_sends: "true"}},
        ]);
    });

    it("puts enter_sends back when the request fails", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions} = setup();
        state.user_settings.enter_sends = false;
        await expect(actions.change_settings({enter_sends: true})).rejects.toThrow();
        expect(state.user_settings.enter_sends).toBe(false);
    });

    it("saves quick changes of a setting in order", async () => {
        const answers: ((response: Response) => void)[] = [];
        const fetch_mock = vi.fn<typeof fetch>().mockImplementation(
            async () =>
                new Promise((resolve) => {
                    answers.push(resolve);
                }),
        );
        vi.stubGlobal("fetch", fetch_mock);
        const {state, actions} = setup();
        state.user_settings.enter_sends = true;
        const first = actions.change_settings({enter_sends: false});
        const second = actions.change_settings({enter_sends: true});
        expect(state.user_settings.enter_sends).toBe(true);
        await vi.waitFor(() => {
            expect(answers).toHaveLength(1);
        });

        // The first one's failure does not undo the second.
        answers[0]!(Response.json({result: "error", msg: "", code: "BAD_REQUEST"}, {status: 400}));
        await expect(first).rejects.toThrow();
        expect(state.user_settings.enter_sends).toBe(true);
        await vi.waitFor(() => {
            expect(answers).toHaveLength(2);
        });
        answers[1]!(Response.json({result: "success", msg: ""}));
        await second;
        expect(requests_of(fetch_mock).map(({params}) => params)).toEqual([
            {enter_sends: "false"},
            {enter_sends: "true"},
        ]);
    });

    it("goes invisible at once, and back when the request fails", async () => {
        const fetch_mock = stub_fetch_sequence([success(), error_reply("BAD_REQUEST")]);
        const {state, actions} = setup();
        state.user_settings.presence_enabled = true;
        const request = actions.change_settings({presence_enabled: false});
        expect(state.user_settings.presence_enabled).toBe(false);
        await request;
        expect(requests_of(fetch_mock)).toEqual([
            {method: "PATCH", path: "/settings", params: {presence_enabled: "false"}},
        ]);

        await expect(actions.change_settings({presence_enabled: true})).rejects.toThrow();
        expect(state.user_settings.presence_enabled).toBe(false);
    });

    it("changes the user list style at once, and back when the request fails", async () => {
        const fetch_mock = stub_fetch_sequence([success(), error_reply("BAD_REQUEST")]);
        const {state, actions} = setup();
        const request = actions.change_settings({user_list_style: "compact"});
        expect(state.user_settings.user_list_style).toBe("compact");
        await request;
        expect(requests_of(fetch_mock)).toEqual([
            {method: "PATCH", path: "/settings", params: {user_list_style: "1"}},
        ]);

        await expect(actions.change_settings({user_list_style: "with_status"})).rejects.toThrow();
        expect(state.user_settings.user_list_style).toBe("compact");
    });

    it("sets the user's status", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const {actions} = setup();
        await actions.update_user_status({
            status_text: "Out sick",
            emoji_name: "hurt",
            emoji_code: "1f915",
            reaction_type: "unicode_emoji",
        });
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/users/me/status",
                params: {
                    status_text: "Out sick",
                    emoji_name: "hurt",
                    emoji_code: "1f915",
                    reaction_type: "unicode_emoji",
                },
            },
        ]);
    });

    it("renders a preview", async () => {
        const fetch_mock = stub_fetch_sequence([success({rendered: "<p>hi</p>"})]);
        const {actions} = setup();
        expect(await actions.render_message("hi")).toBe("<p>hi</p>");
        expect(requests_of(fetch_mock)).toEqual([
            {method: "POST", path: "/messages/render", params: {content: "hi"}},
        ]);
    });

    it("renders a preview with the channel's default code block language", async () => {
        const rendered = success({rendered: "<p>hi</p>"});
        const fetch_mock = stub_fetch_sequence([rendered, success({rendered: "<p>hi</p>"})]);
        const {state, actions} = setup();
        await actions.render_message("hi", {channel_id: 9});
        state.channels[9]!.default_code_block_language = "rust";
        await actions.render_message("hi", {channel_id: 9});
        expect(requests_of(fetch_mock).map((request) => request.params)).toEqual([
            {content: "hi"},
            {content: "hi", default_code_block_language: "rust"},
        ]);
    });

    it("asks for website previews from servers that send them later", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({rendered: "<p>hi</p>"}),
            success({rendered: "<p>hi</p>"}),
        ]);
        const {state, actions} = setup();
        state.realm.zulip_feature_level = 512;
        await actions.render_message("hi", {populate_url_embed_data: true});
        state.realm.zulip_feature_level = 513;
        await actions.render_message("hi", {populate_url_embed_data: true});
        expect(requests_of(fetch_mock).map((request) => request.params)).toEqual([
            {content: "hi"},
            {content: "hi", populate_url_embed_data: "true"},
        ]);
    });
});

describe("set_subscription_property", () => {
    it("changes one personal setting of a channel", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const {state, actions} = setup();
        await actions.set_subscription_property(9, {property: "pin_to_top", value: true});
        await actions.set_subscription_property(9, {property: "color", value: "#e4523d"});
        const requests = requests_of(fetch_mock);
        expect(requests[0]).toEqual({
            method: "POST",
            path: "/users/me/subscriptions/properties",
            params: {
                subscription_data: JSON.stringify([
                    {stream_id: 9, property: "pin_to_top", value: true},
                ]),
            },
        });
        expect(requests[1]?.params["subscription_data"]).toBe(
            JSON.stringify([{stream_id: 9, property: "color", value: "#e4523d"}]),
        );
        expect(state.channels[9]).toMatchObject({pin_to_top: true, color: "#e4523d"});
    });

    it("shows the change before the server answers, and undoes it on failure", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions} = setup();
        const color = state.channels[9]?.color;
        const changing = actions.set_subscription_property(9, {
            property: "color",
            value: "#111111",
        });
        expect(state.channels[9]?.color).toBe("#111111");
        await expect(changing).rejects.toThrow();
        expect(state.channels[9]?.color).toBe(color);
    });

    it("fetches the combined feed again once the server has unmuted a channel", async () => {
        const fetch_mock = stub_fetch_sequence([success(), messages_reply([30, 31])]);
        const {state, actions} = setup();
        state.channels[9]!.is_muted = true;
        state.narrows["combined_feed"] = {
            message_ids: [31],
            found_oldest: true,
            found_newest: true,
            loading: false,
            failed: false,
        };
        const unmuting = actions.set_subscription_property(9, {
            property: "is_muted",
            value: false,
        });
        expect(state.channels[9]?.is_muted).toBe(false);
        expect(fetch_mock).toHaveBeenCalledTimes(1);
        await unmuting;
        await vi.waitFor(() => {
            expect(state.narrows["combined_feed"]?.message_ids).toEqual([30, 31]);
        });
        expect(requests_of(fetch_mock)[1]?.path).toBe("/messages");
    });
});

describe("set_subscription_properties", () => {
    it("changes several personal settings of a channel at once", async () => {
        const fetch_mock = stub_fetch_sequence([success(), error_reply("BAD_REQUEST")]);
        const {state, actions} = setup();
        const changing = actions.set_subscription_properties(9, [
            {property: "is_muted", value: true},
            {property: "desktop_notifications", value: false},
        ]);
        expect(state.channels[9]).toMatchObject({is_muted: true, desktop_notifications: false});
        await changing;
        const [request] = requests_of(fetch_mock);
        expect(request?.params["subscription_data"]).toBe(
            JSON.stringify([
                {stream_id: 9, property: "is_muted", value: true},
                {stream_id: 9, property: "desktop_notifications", value: false},
            ]),
        );

        // A failure undoes all of them, also to follow the user's
        // settings again.
        expect(state.channels[9]?.push_notifications).toBeNull();
        const failing = actions.set_subscription_properties(9, [
            {property: "is_muted", value: false},
            {property: "push_notifications", value: true},
        ]);
        expect(state.channels[9]).toMatchObject({is_muted: false, push_notifications: true});
        await expect(failing).rejects.toThrow();
        expect(state.channels[9]).toMatchObject({is_muted: true, push_notifications: null});
    });
});

describe("set_user_muted", () => {
    it("mutes and unmutes a user", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const {state, actions} = setup();
        const muting = actions.set_user_muted(8, true);
        expect(state.muted_users[8]).toBeDefined();
        await muting;
        await actions.set_user_muted(8, false);
        expect(state.muted_users).toEqual({});
        expect(requests_of(fetch_mock).map((request) => [request.method, request.path])).toEqual([
            ["POST", "/users/me/muted_users/8"],
            ["DELETE", "/users/me/muted_users/8"],
        ]);
    });

    it("undoes the change and rejects with the server's error", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions} = setup();
        await expect(actions.set_user_muted(8, true)).rejects.toThrow();
        expect(state.muted_users).toEqual({});
    });
});

describe("saved snippets", () => {
    it("creates, edits and deletes saved snippets", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({saved_snippet_id: 4}),
            success(),
            success(),
        ]);
        const {actions} = setup();
        await actions.create_saved_snippet({title: "Hi", content: "Hello!"});
        await actions.edit_saved_snippet(4, {title: "Hi", content: "Hello again!"});
        await actions.delete_saved_snippet(4);
        expect(
            requests_of(fetch_mock).map((request) => [
                request.method,
                request.path,
                request.params,
            ]),
        ).toEqual([
            ["POST", "/saved_snippets", {title: "Hi", content: "Hello!"}],
            ["PATCH", "/saved_snippets/4", {title: "Hi", content: "Hello again!"}],
            ["DELETE", "/saved_snippets/4", {}],
        ]);
    });

    it("rejects with the server's error", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {actions} = setup();
        await expect(actions.delete_saved_snippet(4)).rejects.toThrow();
    });
});

describe("navigation views", () => {
    it("unpins a view by adding it, and pins it again by removing it", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success(), success()]);
        const state = make_app_state();
        const {actions} = setup(state);
        await actions.set_navigation_view_pinned("narrow/is/mentioned", false);
        state.navigation_views["narrow/is/mentioned"] = {
            fragment: "narrow/is/mentioned",
            is_pinned: false,
        };
        await actions.set_navigation_view_pinned("narrow/is/mentioned", true);
        state.navigation_views["narrow/is/alerted"] = {
            fragment: "narrow/is/alerted",
            is_pinned: true,
            name: "Alerts",
        };
        await actions.set_navigation_view_pinned("narrow/is/alerted", false);
        expect(
            requests_of(fetch_mock).map((request) => [
                request.method,
                request.path,
                request.params,
            ]),
        ).toEqual([
            ["POST", "/navigation_views", {fragment: "narrow/is/mentioned", is_pinned: "false"}],
            ["DELETE", "/navigation_views/narrow%2Fis%2Fmentioned", {}],
            ["PATCH", "/navigation_views/narrow%2Fis%2Falerted", {is_pinned: "false"}],
        ]);
    });
});

describe("load_messages", () => {
    it("stores messages by id, with the changes that came meanwhile", async () => {
        const response = Promise.withResolvers<Response>();
        const fetch_mock = vi.fn(async () => response.promise);
        vi.stubGlobal("fetch", fetch_mock);
        const {state, actions} = setup();
        const loading = actions.load_messages([41, 42]);
        const [input] = requests_of(fetch_mock);
        expect(input).toEqual({
            method: "GET",
            path: "/messages",
            params: {
                message_ids: "[41,42]",
                apply_markdown: "true",
                client_gravatar: "false",
                allow_empty_topic_name: "true",
            },
        });
        actions.note_events([
            server_event_schema.parse({
                id: 1,
                type: "delete_message",
                message_type: "stream",
                message_ids: [42],
                stream_id: 9,
                topic: "lunch",
            }),
        ]);
        response.resolve(
            success_response({
                messages: [
                    server_stream_message({id: 41, flags: ["read"]}),
                    server_stream_message({id: 42, flags: ["read"]}),
                ],
            }),
        );
        await loading;
        expect(state.messages[41]?.id).toBe(41);
        expect(state.messages[42]).toBeUndefined();
        expect(state.narrows).toEqual({});
    });
});

describe("search narrows", () => {
    const narrow: Narrow = {
        kind: "filter",
        terms: [{operator: "search", operand: "lunch", negated: false}],
    };
    const key = narrow_key(narrow);

    function search_reply(ids: number[], older = false): [number, unknown] {
        return success({
            messages: ids.map((id) => ({
                ...server_stream_message({id}),
                flags: ["read"],
                match_content: `<p><span class="highlight">lunch</span> ${id}</p>`,
                match_subject: "lunch",
            })),
            found_oldest: older,
            found_newest: true,
            found_anchor: false,
            history_limited: false,
        });
    }

    it("keeps the server's highlights of fetched messages", async () => {
        const fetch_mock = stub_fetch_sequence([search_reply([30, 31]), search_reply([20], true)]);
        const {state, actions} = setup();
        await actions.load_narrow(narrow);
        await actions.load_older(narrow);
        expect(requests_of(fetch_mock)[0]?.params["narrow"]).toBe(
            '[{"operator":"search","operand":"lunch"}]',
        );
        expect(state.narrows[key]?.message_ids).toEqual([20, 30, 31]);
        expect(state.narrows[key]?.search_matches).toEqual({
            20: {
                match_content: '<p><span class="highlight">lunch</span> 20</p>',
                match_subject: "lunch",
            },
            30: {
                match_content: '<p><span class="highlight">lunch</span> 30</p>',
                match_subject: "lunch",
            },
            31: {
                match_content: '<p><span class="highlight">lunch</span> 31</p>',
                match_subject: "lunch",
            },
        });
    });

    it("adds and removes messages the server says match", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({
                messages: {
                    41: {match_content: "<p>new</p>", match_subject: "lunch"},
                },
            }),
        ]);
        const state = make_app_state({
            messages: {
                30: make_channel_message({id: 30}),
                41: make_channel_message({id: 41}),
            },
            narrows: {
                [key]: {
                    message_ids: [30],
                    found_oldest: false,
                    found_newest: true,
                    loading: false,
                    failed: false,
                    search_matches: {30: {match_content: "<p>old</p>", match_subject: "lunch"}},
                },
            },
        });
        const {actions} = setup(state);
        expect(await actions.check_narrow_matches(key, [30, 41, 42])).toEqual(new Set([41]));
        expect(requests_of(fetch_mock)[0]).toEqual({
            method: "GET",
            path: "/messages/matches_narrow",
            params: {
                msg_ids: "[30,41,42]",
                narrow: '[{"operator":"search","operand":"lunch"}]',
            },
        });
        expect(state.narrows[key]?.message_ids).toEqual([41]);
        expect(state.narrows[key]?.search_matches).toEqual({
            41: {match_content: "<p>new</p>", match_subject: "lunch"},
        });
    });

    it("ignores narrows that are not loaded, or dropped during the request", async () => {
        const fetch_mock = stub_fetch_sequence([success({messages: {}})]);
        const state = make_app_state({
            narrows: {
                [key]: {
                    message_ids: [],
                    found_oldest: true,
                    found_newest: true,
                    loading: false,
                    failed: false,
                },
            },
        });
        const {actions} = setup(state);
        expect(await actions.check_narrow_matches("channel:9", [41])).toBeUndefined();
        expect(await actions.check_narrow_matches("bogus", [41])).toBeUndefined();
        expect(fetch_mock).not.toHaveBeenCalled();
        const checking = actions.check_narrow_matches(key, [41]);
        Reflect.deleteProperty(state.narrows, key);
        await checking;
        expect(state.narrows[key]).toBeUndefined();
    });
});

describe("scheduled messages", () => {
    it("schedules a channel message and returns its id", async () => {
        const fetch_mock = stub_fetch_sequence([success({scheduled_message_id: 70})]);
        const {actions} = setup();
        expect(
            await actions.schedule_message(
                {kind: "channel", channel_id: 9, topic: "lunch"},
                "Later",
                1_764_600_000,
            ),
        ).toBe(70);
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/scheduled_messages",
                params: {
                    type: "stream",
                    to: "9",
                    topic: "lunch",
                    content: "Later",
                    scheduled_delivery_timestamp: "1764600000",
                    read_by_sender: "true",
                },
            },
        ]);
    });

    it("schedules and deletes a direct message", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({scheduled_message_id: 70}),
            success(),
            success(),
        ]);
        const {actions} = setup();
        await actions.schedule_message({kind: "dm", user_ids: [8, 12]}, "Later", 1_764_700_000);
        await actions.reschedule_message(70, 1_764_800_000);
        await actions.delete_scheduled_message(70);
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/scheduled_messages",
                params: {
                    type: "direct",
                    to: "[8,12]",
                    content: "Later",
                    scheduled_delivery_timestamp: "1764700000",
                    read_by_sender: "true",
                },
            },
            {
                method: "PATCH",
                path: "/scheduled_messages/70",
                params: {scheduled_delivery_timestamp: "1764800000"},
            },
            {method: "DELETE", path: "/scheduled_messages/70", params: {}},
        ]);
    });
});

describe("the left sidebar views' menus", () => {
    it("changes the views' settings at once and on the server", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success(), success()]);
        const {state, actions} = setup();
        state.realm.zulip_feature_level = 454;
        await actions.change_settings({starred_message_counts: false});
        await actions.change_settings({
            web_left_sidebar_unreads_count_summary: false,
            web_home_view: "recent_topics",
        });
        await actions.change_settings({
            web_left_sidebar_show_channel_folders: false,
            web_stream_unreads_count_display_policy: "no_channels",
            web_channel_default_view: "channel_feed",
        });
        expect(state.user_settings).toMatchObject({
            starred_message_counts: false,
            web_home_view: "recent_topics",
            web_stream_unreads_count_display_policy: "no_channels",
            web_channel_default_view: "channel_feed",
        });
        expect(requests_of(fetch_mock)).toEqual([
            {method: "PATCH", path: "/settings", params: {starred_message_counts: "false"}},
            {
                method: "PATCH",
                path: "/settings",
                params: {web_left_sidebar_unreads_count_summary: "false", web_home_view: "recent"},
            },
            {
                method: "PATCH",
                path: "/settings",
                params: {
                    web_left_sidebar_show_channel_folders: "false",
                    web_stream_unreads_count_display_policy: "3",
                    web_channel_default_view: "2",
                },
            },
        ]);
    });

    it("puts the views' settings back when the server refuses them", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions} = setup();
        const changing = actions.change_settings({starred_message_counts: false});
        expect(state.user_settings.starred_message_counts).toBe(false);
        await expect(changing).rejects.toThrow();
        expect(state.user_settings.starred_message_counts).toBe(true);
    });

    it("marks only the scope's messages as read, before the server answers", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions} = setup(make_unread_state());
        const marking = actions.mark_all_as_read("topics_not_followed");
        expect(state.unread_message_ids).toEqual({52: true, 53: true});
        await expect(marking).rejects.toThrow();
        expect(state.unread_message_ids).toEqual({50: true, 51: true, 52: true, 53: true});
    });

    it("marks each scope's unread messages as read", async () => {
        const done = success({
            processed_count: 1,
            updated_count: 1,
            first_processed_id: 1,
            last_processed_id: 1,
            found_oldest: true,
            found_newest: true,
        });
        const fetch_mock = stub_fetch_sequence([done, done, done]);
        const {actions} = setup();
        await actions.mark_all_as_read("muted_topics");
        await actions.mark_all_as_read("topics_not_followed");
        await actions.mark_all_as_read("all_messages");
        expect(requests_of(fetch_mock).map((request) => request.params["narrow"])).toEqual([
            JSON.stringify([
                {operator: "is", operand: "unread"},
                {operator: "is", operand: "muted"},
            ]),
            JSON.stringify([
                {operator: "is", operand: "unread"},
                {operator: "is", operand: "followed", negated: true},
                {operator: "is", operand: "dm", negated: true},
            ]),
            JSON.stringify([{operator: "is", operand: "unread"}]),
        ]);
    });

    it("unstars every starred message", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const {state, actions} = setup();
        state.starred_message_ids = {4: true, 7: true};
        const unstarring = actions.unstar_all_messages();
        expect(state.starred_message_ids).toEqual({});
        await unstarring;
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/messages/flags",
                params: {messages: "[4,7]", op: "remove", flag: "starred"},
            },
        ]);
    });
});

describe("unstar_all_messages", () => {
    it("stars the messages again when the server refuses", async () => {
        stub_fetch_sequence([error_reply("BAD_REQUEST")]);
        const {state, actions} = setup();
        state.starred_message_ids = {4: true, 7: true};
        await expect(actions.unstar_all_messages()).rejects.toThrow();
        expect(state.starred_message_ids).toEqual({4: true, 7: true});
    });

    it("sends nothing when no message is starred", async () => {
        const fetch_mock = stub_fetch_sequence([]);
        await setup().actions.unstar_all_messages();
        expect(fetch_mock).not.toHaveBeenCalled();
    });
});

describe("reminders", () => {
    it("schedules a reminder, with a note only when there is one", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({reminder_id: 17}),
            success({reminder_id: 18}),
        ]);
        const {actions} = setup();
        expect(await actions.create_reminder(42, 1_764_600_000, "Reply to this")).toBe(17);
        expect(await actions.create_reminder(43, 1_764_700_000, "")).toBe(18);
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/reminders",
                params: {
                    message_id: "42",
                    scheduled_delivery_timestamp: "1764600000",
                    note: "Reply to this",
                },
            },
            {
                method: "POST",
                path: "/reminders",
                params: {message_id: "43", scheduled_delivery_timestamp: "1764700000"},
            },
        ]);
    });

    it("deletes a reminder", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const {actions} = setup();
        await actions.delete_reminder(17);
        expect(requests_of(fetch_mock)).toEqual([
            {method: "DELETE", path: "/reminders/17", params: {}},
        ]);
    });
});
