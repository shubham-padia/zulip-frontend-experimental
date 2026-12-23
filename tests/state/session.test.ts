// @vitest-environment jsdom

import {createEffect, createRoot, flush, onSettled} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import * as z from "zod/mini";

import {get_messages} from "../../src/api/messages.ts";
import {UnsupportedServerError, min_zulip_feature_level} from "../../src/api/register.ts";
import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import type {Draft} from "../../src/compose/compose_drafts.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import {draft_sync_delay_ms} from "../../src/drafts/draft_sync.ts";
import {leave_for_page, reload_page} from "../../src/leave_page.ts";
import {close_login_prompt, login_prompt, open_login_prompt} from "../../src/login/login_prompt.ts";
import {message_edits} from "../../src/message_actions/message_edits.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import {read_user_setting} from "../../src/settings/settings_data.ts";
import {is_app_outdated} from "../../src/state/app_update.ts";
import {narrow_key} from "../../src/state/narrow_key.ts";
import {start_session} from "../../src/state/session.ts";
import {take_open_draft_id} from "../../src/storage/open_draft_storage.ts";
import {
    load_spectator_settings,
    save_spectator_setting,
} from "../../src/storage/spectator_settings_storage.ts";
import {
    register_payload,
    server_private_message,
    server_stream_message,
} from "../fixtures/server_payloads.ts";

vi.mock(import("../../src/state/app_update.ts"), () => ({
    is_app_outdated: vi.fn<() => Promise<boolean>>(),
}));
vi.mock("../../src/leave_page.ts", () => ({leave_for_page: vi.fn(), reload_page: vi.fn()}));

const account = {csrf_token: "test-csrf-token"};

// How long the session waits for a first conversation to load.
const FIRST_NARROW_WAIT_MS = 3000;
// How long it waits for the event of a message that was sent.
const SENT_EVENT_TIMEOUT_MS = 5000;

// A page of the server's own, rather than an answer of its API.
type Page = {html: string};

type Reply = [number, unknown] | Promise<[number, unknown]> | Page | "hang";

// A fetch stub that answers each "METHOD /path" from its own list of
// replies, in order. A poll with no reply left waits until aborted.
function stub_server(routes: Record<string, Reply[]>): {
    calls: () => string[];
    params: (route: string) => Record<string, string>[];
} {
    const log: {route: string; params: Record<string, string>}[] = [];
    const fetch_mock = vi.fn<typeof fetch>(async (input, init) => {
        if (typeof input !== "string") {
            throw new TypeError("Expected a URL string");
        }
        const url = new URL(input, "http://zulip.test");
        const body = init?.body;
        const params = body instanceof URLSearchParams ? body : url.searchParams;
        // The preload of every narrow's messages has its own route.
        const preload = params.get("narrow") === "[]" ? " (preload)" : "";
        const route = `${init?.method ?? "GET"} ${url.pathname.replace(/^\/json/, "")}${preload}`;
        log.push({route, params: Object.fromEntries(params)});
        const reply = routes[route]?.shift() ?? "hang";
        if (reply === "hang") {
            return new Promise<Response>((_resolve, reject) => {
                init?.signal?.addEventListener("abort", () => {
                    reject(new DOMException("Aborted", "AbortError"));
                });
            });
        }
        if ("html" in reply) {
            return new Response(reply.html);
        }
        const [status, body_json] = await reply;
        return Response.json(body_json, {status});
    });
    vi.stubGlobal("fetch", fetch_mock);
    return {
        calls: () => log.map((entry) => entry.route),
        params: (route) =>
            log.filter((entry) => entry.route === route).map((entry) => entry.params),
    };
}

function events(...list: Record<string, unknown>[]): [number, unknown] {
    return [200, {result: "success", msg: "", events: list}];
}

function ok(fields: Record<string, unknown> = {}): Reply {
    return [200, {result: "success", msg: "", ...fields}];
}

beforeEach(() => {
    vi.mocked(is_app_outdated).mockReset().mockResolvedValue(false);
    vi.mocked(reload_page).mockReset();
    vi.mocked(leave_for_page).mockReset();
});

afterEach(() => {
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

// As the server answers a browser that is not signed in.
function spectator_payload(): Record<string, unknown> {
    const {last_event_id, presence_last_update_id, ...payload} = register_payload({queue_id: null});
    return payload;
}

const signed_out_reply: Reply = [401, {result: "error", msg: "", code: "UNAUTHORIZED"}];

describe("start_session", () => {
    it("builds the state from register and applies events to the store", async () => {
        const server = stub_server({
            "POST /register": [[200, register_payload()]],
            "GET /events": [
                events({
                    type: "message",
                    message: server_stream_message({id: 41}),
                    flags: [],
                    id: 0,
                }),
                events({
                    type: "delete_message",
                    message_type: "stream",
                    message_ids: [41],
                    stream_id: 9,
                    topic: "lunch",
                    id: 1,
                }),
            ],
            "GET /users/me/9/topics": [ok({topics: [{name: "lunch", max_id: 30}]})],
        });
        const on_end = vi.fn();
        const session = await start_session(account, {on_end});
        const {state} = session.context;
        expect(state.current_user_id).toBe(11);
        expect(state.realm.realm_name).toBe("Zulip Dev");
        await vi.waitFor(() => {
            expect(server.params("GET /events")).toHaveLength(3);
        });
        // The session reports the user's presence.
        expect(server.params("POST /users/me/presence")).toMatchObject([{ping_only: "true"}]);
        expect(state.messages[41]).toBeUndefined();
        expect(state.unread_message_ids[41]).toBeUndefined();
        expect(server.params("GET /events").map((params) => params["last_event_id"])).toEqual([
            "-1",
            "0",
            "1",
        ]);
        // The deleted message was its topic's newest.
        await vi.waitFor(() => {
            expect(state.topics[9]).toEqual([
                {topic: "dinner", max_message_id: 34},
                {topic: "lunch", max_message_id: 30},
            ]);
        });
        void session.stop();
        void session.stop();
        await vi.waitFor(() => {
            expect(server.calls().filter((call) => call === "DELETE /events")).toHaveLength(1);
        });
        expect(server.params("DELETE /events")).toEqual([{queue_id: "1764500000:1"}]);
        expect(on_end).not.toHaveBeenCalled();
    });

    it("tells listeners about received and edited messages", async () => {
        stub_server({
            "POST /register": [[200, register_payload()]],
            "GET /events": [
                events(
                    {type: "message", message: server_stream_message({id: 41}), flags: [], id: 0},
                    {type: "message", message: server_stream_message({id: 42}), flags: [], id: 1},
                ),
                events({type: "heartbeat", id: 2}),
                events({
                    type: "update_message",
                    user_id: 8,
                    edit_timestamp: 1_764_600_000,
                    message_id: 41,
                    message_ids: [41],
                    flags: ["mentioned"],
                    rendering_only: false,
                    rendered_content: "<p>@Iago</p>",
                    content: "@**Iago**",
                    id: 3,
                }),
            ],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        const received: {ids: number[]; stored: boolean}[] = [];
        const stop_listening = session.context.on_received_messages((ids) => {
            received.push({
                ids,
                stored: ids.every((id) => session.context.state.messages[id] !== undefined),
            });
        });
        await vi.waitFor(() => {
            expect(received).toEqual([
                {ids: [41, 42], stored: true},
                {ids: [41], stored: true},
            ]);
        });
        stop_listening();
        void session.stop();
    });

    it("applies a poll's events in one update", async () => {
        const {promise: poll, resolve: send_events} = Promise.withResolvers<[number, unknown]>();
        stub_server({"POST /register": [[200, register_payload()]], "GET /events": [poll]});
        const session = await start_session(account, {on_end: vi.fn()});
        const {state} = session.context;
        const seen: [boolean, boolean | undefined][] = [];
        const dispose = createRoot((dispose_root) => {
            createEffect(
                () => [state.messages[41] !== undefined, state.messages[41]?.is_read] as const,
                ([stored, is_read]) => {
                    seen.push([stored, is_read]);
                },
            );
            return dispose_root;
        });
        flush();
        send_events(
            events(
                {type: "message", message: server_stream_message({id: 41}), flags: [], id: 0},
                {
                    type: "update_message_flags",
                    op: "add",
                    flag: "read",
                    messages: [41],
                    all: false,
                    id: 1,
                },
            ),
        );
        await vi.waitFor(() => {
            expect(seen).toHaveLength(2);
        });
        // The effect ran once for the poll, and never saw the message
        // as unread, between its two events.
        expect(seen).toEqual([
            [false, undefined],
            [true, true],
        ]);
        expect(state.unread_message_ids[41]).toBeUndefined();
        dispose();
        void session.stop();
    });

    it("shows a typist until their typing expires", async () => {
        stub_server({
            "POST /register": [
                [200, register_payload({server_typing_started_expiry_period_milliseconds: 50})],
            ],
            "GET /events": [
                events({
                    type: "typing",
                    op: "start",
                    message_type: "stream",
                    sender: {user_id: 8, email: "hamlet@zulip.com"},
                    stream_id: 9,
                    topic: "lunch",
                    id: 0,
                }),
            ],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        const {state} = session.context;
        await vi.waitFor(() => {
            expect(state.typing_user_ids).toEqual({"topic:9:lunch": [8]});
        });
        await vi.waitFor(() => {
            expect(state.typing_user_ids).toEqual({});
        });
        void session.stop();
    });

    it("lets a component call actions where Solid forbids flush()", async () => {
        stub_server({
            "POST /register": [[200, register_payload()]],
            "POST /messages/flags": [ok()],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        const {state, actions} = session.context;
        let marking: Promise<void> | undefined;
        const dispose = createRoot((dispose_root) => {
            onSettled(() => {
                marking = actions.mark_as_read([30]);
            });
            return dispose_root;
        });
        flush();
        await marking;
        expect(state.unread_message_ids[30]).toBeUndefined();
        dispose();
        void session.stop();
    });

    it("fetches again the narrows that events leave incomplete", async () => {
        const fetched = (ids: number[]): Reply =>
            ok({
                messages: ids.map((id) => ({...server_stream_message({id}), flags: ["read"]})),
                found_oldest: true,
                found_newest: true,
            });
        const {promise: poll, resolve: send_events} = Promise.withResolvers<[number, unknown]>();
        const server = stub_server({
            "POST /register": [[200, register_payload()]],
            "GET /messages": [fetched([30]), fetched([30, 37])],
            "GET /events": [poll],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        const {state, actions} = session.context;
        await actions.load_narrow({kind: "combined_feed"});
        send_events(
            events(
                {
                    type: "subscription",
                    op: "update",
                    stream_id: 9,
                    property: "is_muted",
                    value: true,
                    id: 0,
                },
                {
                    type: "subscription",
                    op: "update",
                    stream_id: 9,
                    property: "is_muted",
                    value: false,
                    id: 1,
                },
            ),
        );
        await vi.waitFor(() => {
            expect(state.narrows["combined_feed"]?.message_ids).toEqual([30, 37]);
        });
        expect(server.params("GET /messages")).toHaveLength(2);
        void session.stop();
    });

    it("aborts the requests of actions when stopped", async () => {
        stub_server({"POST /register": [[200, register_payload()]]});
        const session = await start_session(account, {on_end: vi.fn()});
        const loading = session.context.actions.load_narrow({kind: "dm", user_ids: [8]});
        void session.stop();
        await expect(loading).rejects.toThrow("Aborted");
    });

    it("re-registers and replaces the state when the queue is gone", async () => {
        const {promise: first_poll, resolve: expire_queue} =
            Promise.withResolvers<[number, unknown]>();
        const fetched = (id: number): Reply =>
            ok({
                messages: [{...server_stream_message({id}), flags: ["read"]}],
                found_oldest: true,
                found_newest: true,
            });
        const server = stub_server({
            "POST /register": [
                [200, register_payload()],
                [
                    200,
                    register_payload({
                        queue_id: "q2",
                        last_event_id: 7,
                        realm_name: "Elsinore",
                    }),
                ],
            ],
            "GET /users/me/9/topics": [ok({topics: []}), ok({topics: []})],
            "GET /messages": [fetched(30), fetched(31)],
            "GET /events": [first_poll],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        const {state, actions} = session.context;
        await actions.load_narrow({kind: "channel", channel_id: 9});
        expect(state.narrows["channel:9"]?.message_ids).toEqual([30]);

        expire_queue([400, {result: "error", msg: "", code: "BAD_EVENT_QUEUE_ID"}]);
        await vi.waitFor(() => {
            expect(state.narrows["channel:9"]?.message_ids).toEqual([31]);
        });
        expect(state.realm.realm_name).toBe("Elsinore");
        expect(Object.keys(state.messages)).toEqual(["31"]);
        expect(server.params("GET /events").at(-1)).toEqual({
            queue_id: "q2",
            last_event_id: "7",
            dont_block: "false",
        });
        void session.stop();
        await vi.waitFor(() => {
            expect(server.params("DELETE /events")).toEqual([{queue_id: "q2"}]);
        });
    });

    it("loads the new app, with the draft and the place, when its code changed", async () => {
        const server = stub_server({
            "POST /register": [[200, register_payload()]],
            "GET /events": [events({type: "restart", zulip_feature_level: 900, id: 0})],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        const {state, connection} = session.context;
        await vi.waitFor(() => {
            expect(connection.reload_pending()).toBe(true);
        });
        expect(reload_page).not.toHaveBeenCalled();

        vi.mocked(is_app_outdated).mockResolvedValue(true);
        window.location.hash = "#feed";
        compose_controller(state).start(
            {message_type: "channel", trigger: "reply_button", channel_id: 9, topic: "lunch"},
            undefined,
        );
        compose_controller(state).set_content("Half a message");
        connection.reload();
        await vi.waitFor(() => {
            expect(reload_page).toHaveBeenCalledOnce();
        });
        expect(take_open_draft_id(state.current_user_id)).toBeDefined();
        // The page goes, so nothing registers again.
        expect(server.params("POST /register")).toHaveLength(1);
        window.location.hash = "";
        await session.stop();
    });

    it("reloads when the server asks its web clients to", async () => {
        const server = stub_server({
            "POST /register": [[200, register_payload()], "hang"],
            "GET /events": [events({type: "web_reload_client", immediate: false, id: 0}), "hang"],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        await vi.waitFor(() => {
            expect(session.context.connection.reload_pending()).toBe(true);
        });
        expect(server.params("POST /register")).toHaveLength(1);
        void session.stop();
    });

    it("reloads at once when the server says so", async () => {
        const server = stub_server({
            "POST /register": [[200, register_payload()], "hang"],
            "GET /events": [events({type: "web_reload_client", immediate: true, id: 0})],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        await vi.waitFor(() => {
            expect(server.params("POST /register")).toHaveLength(2);
        });
        void session.stop();
    });

    it("reloads only its data to keep an unfinished edit", async () => {
        const server = stub_server({
            "POST /register": [[200, register_payload()], "hang"],
            "GET /events": ["hang"],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        vi.mocked(is_app_outdated).mockResolvedValue(true);
        message_edits(session.context.state).start(30, "edit");
        session.context.connection.reload();
        await vi.waitFor(() => {
            expect(server.params("POST /register")).toHaveLength(2);
        });
        expect(reload_page).not.toHaveBeenCalled();
        void session.stop();
    });

    it("loads the new app when a part of the old one is gone", async () => {
        stub_server({"POST /register": [[200, register_payload()]]});
        const session = await start_session(account, {on_end: vi.fn()});
        vi.mocked(is_app_outdated).mockResolvedValue(true);
        window.dispatchEvent(new Event("vite:preloadError"));
        await vi.waitFor(() => {
            expect(reload_page).toHaveBeenCalledOnce();
        });
        void session.stop();
    });

    it("asks for a reload when the server restarts with a new feature level", async () => {
        const level = 527;
        const server = stub_server({
            "POST /register": [
                [200, register_payload()],
                [200, register_payload({queue_id: "q2", last_event_id: 3})],
            ],
            "GET /events": [
                events({type: "restart", zulip_feature_level: level, id: 0}),
                events({type: "restart", zulip_feature_level: level + 1, id: 1}),
            ],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        const {state, connection} = session.context;
        const statuses: string[] = [];
        createRoot(() => {
            createEffect(
                () => connection.status(),
                (status) => {
                    statuses.push(
                        status.kind === "reloading" && status.is_update === true
                            ? "reloading for an update"
                            : status.kind,
                    );
                },
            );
        });
        await vi.waitFor(() => {
            expect(connection.reload_pending()).toBe(true);
        });
        expect(state.realm.zulip_feature_level).toBe(level + 1);

        connection.reload();
        await vi.waitFor(() => {
            expect(server.params("GET /events").at(-1)).toEqual({
                queue_id: "q2",
                last_event_id: "3",
                dont_block: "false",
            });
        });
        expect(connection.reload_pending()).toBe(false);
        // The client dropped the old queue, so it deletes it.
        await vi.waitFor(() => {
            expect(server.params("DELETE /events")).toEqual([{queue_id: "1764500000:1"}]);
        });
        flush();
        expect(statuses).toEqual(["connected", "reloading for an update", "connected"]);
        connection.retry_now();
        void session.stop();
    });

    it("preloads the newest messages, and again after re-registering", async () => {
        const {promise: first_poll, resolve: expire_queue} =
            Promise.withResolvers<[number, unknown]>();
        const preloaded = (id: number): Reply =>
            ok({
                messages: [{...server_stream_message({id}), flags: ["read"]}],
                found_oldest: false,
                found_newest: true,
            });
        const server = stub_server({
            "POST /register": [
                [200, register_payload()],
                [200, register_payload({queue_id: "q2"})],
            ],
            "GET /messages (preload)": [preloaded(30), preloaded(31)],
            "GET /messages": [
                ok({messages: [], found_oldest: true, found_newest: true}),
                ok({messages: [], found_oldest: true, found_newest: true}),
            ],
            "GET /events": [first_poll],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        const {state, actions} = session.context;
        // The preload waits for the first narrow.
        await actions.load_narrow({kind: "dm", user_ids: [8]});
        await vi.waitFor(() => {
            expect(state.held_from_id).toBe(30);
        });
        expect(server.calls().filter((call) => call.startsWith("GET /messages"))).toEqual([
            "GET /messages",
            "GET /messages (preload)",
        ]);
        expect(server.params("GET /messages (preload)")[0]).toMatchObject({
            anchor: "newest",
            num_before: "1000",
            num_after: "0",
        });

        expire_queue([400, {result: "error", msg: "", code: "BAD_EVENT_QUEUE_ID"}]);
        await vi.waitFor(() => {
            expect(state.held_from_id).toBe(31);
        });
        expect(Object.keys(state.messages)).toEqual(["31"]);
        void session.stop();
    });

    it("keeps a message being sent when it re-registers", async () => {
        const {promise: first_poll, resolve: expire_queue} =
            Promise.withResolvers<[number, unknown]>();
        const {promise: second_poll, resolve: deliver} = Promise.withResolvers<[number, unknown]>();
        const {promise: send_answer, resolve: refuse} = Promise.withResolvers<[number, unknown]>();
        const fetched = (id: number): Reply =>
            ok({
                messages: [{...server_stream_message({id}), flags: ["read"]}],
                found_oldest: true,
                found_newest: true,
            });
        stub_server({
            "POST /register": [
                [200, register_payload()],
                [200, register_payload({queue_id: "q2"})],
            ],
            "GET /users/me/9/topics": [ok({topics: []}), ok({topics: []})],
            "GET /messages": [fetched(30), fetched(31)],
            "POST /messages": [send_answer],
            "GET /events": [first_poll, second_poll],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        const {state, actions} = session.context;
        await actions.load_narrow({kind: "channel", channel_id: 9});
        const on_delivered_late = vi.fn();
        const sending = actions.send_message(
            {kind: "channel", channel_id: 9, topic: "test"},
            "hi",
            {on_delivered_late},
        );
        flush();
        const local_id = state.narrows["channel:9"]!.message_ids.at(-1)!;

        expire_queue([400, {result: "error", msg: "", code: "BAD_EVENT_QUEUE_ID"}]);
        await vi.waitFor(() => {
            expect(state.narrows["channel:9"]?.message_ids).toEqual([31, local_id]);
        });
        refuse([500, {result: "error", msg: "", code: "BAD_REQUEST"}]);
        await expect(sending).rejects.toThrow();
        expect(state.messages[local_id]?.failed_request).toBe(true);

        // The server has it after all.
        deliver([
            200,
            {
                result: "success",
                msg: "",
                events: [
                    {
                        id: 1,
                        type: "message",
                        flags: ["read"],
                        local_message_id: String(local_id),
                        message: server_stream_message({id: 32}),
                    },
                ],
            },
        ]);
        await vi.waitFor(() => {
            expect(on_delivered_late).toHaveBeenCalledTimes(1);
        });
        expect(state.narrows["channel:9"]?.message_ids).toEqual([31, 32]);
        void session.stop();
    });

    it("frees the queue when the user leaves the page, and registers on their return", async () => {
        const server = stub_server({
            "POST /register": [
                [200, register_payload()],
                [200, register_payload({queue_id: "q2"})],
            ],
            "DELETE /events": [ok(), ok()],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        const show = (persisted: boolean): void => {
            window.dispatchEvent(Object.assign(new Event("pageshow"), {persisted}));
        };
        show(false);
        window.dispatchEvent(new Event("pagehide"));
        await new Promise((resolve) => setTimeout(resolve, 0));
        const polls = (): number =>
            server.calls().filter((route) => route === "GET /events").length;
        expect(polls()).toBe(1);
        expect(server.params("DELETE /events")).toEqual([
            {queue_id: register_payload()["queue_id"]},
        ]);

        show(true);
        await vi.waitFor(() => {
            expect(polls()).toBe(2);
        });
        expect(server.params("GET /events")[1]).toMatchObject({queue_id: "q2"});
        await session.stop();
        expect(server.params("DELETE /events")[1]).toEqual({queue_id: "q2"});
    });

    it("keeps failed sends when it re-registers", async () => {
        const {promise: first_poll, resolve: expire_queue} =
            Promise.withResolvers<[number, unknown]>();
        const fetched = (id: number): Reply =>
            ok({
                messages: [{...server_stream_message({id}), flags: ["read"]}],
                found_oldest: true,
                found_newest: true,
            });
        stub_server({
            "POST /register": [
                [200, register_payload()],
                [200, register_payload({queue_id: "q2"})],
            ],
            "GET /users/me/9/topics": [ok({topics: []}), ok({topics: []})],
            "GET /messages": [fetched(30), fetched(31)],
            "POST /messages": [[500, {result: "error", msg: "", code: "BAD_REQUEST"}]],
            "GET /events": [first_poll],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        const {state, actions} = session.context;
        await actions.load_narrow({kind: "channel", channel_id: 9});
        await expect(
            actions.send_message({kind: "channel", channel_id: 9, topic: "test"}, "hi"),
        ).rejects.toMatchObject({name: "ApiError"});
        const failed_id = state.narrows["channel:9"]!.message_ids.at(-1)!;
        expect(state.messages[failed_id]?.failed_request).toBe(true);

        expire_queue([400, {result: "error", msg: "", code: "BAD_EVENT_QUEUE_ID"}]);
        await vi.waitFor(() => {
            expect(state.narrows["channel:9"]?.message_ids).toEqual([31, failed_id]);
        });
        expect(state.messages[failed_id]?.failed_request).toBe(true);
        actions.dismiss_failed_message(failed_id);
        flush();
        expect(state.narrows["channel:9"]?.message_ids).toEqual([31]);
        void session.stop();
    });

    it("shows a narrow whose fetch after re-registering fails as failed", async () => {
        const {promise: first_poll, resolve: expire_queue} =
            Promise.withResolvers<[number, unknown]>();
        stub_server({
            "POST /register": [
                [200, register_payload()],
                [200, register_payload({queue_id: "q2"})],
            ],
            "GET /users/me/9/topics": [ok({topics: []}), ok({topics: []})],
            "GET /messages": [
                ok({
                    messages: [{...server_stream_message({id: 30}), flags: ["read"]}],
                    found_oldest: true,
                    found_newest: true,
                }),
                [400, {result: "error", msg: "", code: "BAD_REQUEST"}],
                ok({messages: [], found_oldest: true, found_newest: true}),
            ],
            "GET /events": [first_poll],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        const {state, actions} = session.context;
        const narrow = {kind: "channel", channel_id: 9} as const;
        await actions.load_narrow(narrow);

        expire_queue([400, {result: "error", msg: "", code: "BAD_EVENT_QUEUE_ID"}]);
        await vi.waitFor(() => {
            expect(state.narrows["channel:9"]).toMatchObject({loading: false, failed: true});
        });
        expect(state.narrows["channel:9"]?.message_ids).toEqual([]);
        // A feed's retry loads it again.
        await actions.load_narrow(narrow);
        expect(state.narrows["channel:9"]).toMatchObject({found_newest: true, failed: false});
        void session.stop();
    });

    it("ends the session when the browser is signed out", async () => {
        stub_server({
            "POST /register": [[200, register_payload()]],
            "GET /events": [[401, {result: "error", msg: "", code: "UNAUTHORIZED"}]],
        });
        const on_end = vi.fn();
        const session = await start_session(account, {on_end});
        await vi.waitFor(() => {
            expect(on_end).toHaveBeenCalledWith("session_lost");
        });
        // The shell stops the session after it ended.
        void session.stop();
        void session.stop();
        expect(on_end).toHaveBeenCalledTimes(1);
    });

    it("ends the session when another tab signed in", async () => {
        stub_server({
            "POST /register": [[200, register_payload()]],
            "POST /messages": [[403, {result: "error", msg: "", code: "CSRF_FAILED"}]],
        });
        const on_end = vi.fn();
        const session = await start_session({csrf_token: "test-csrf-token"}, {on_end});
        await expect(
            session.context.actions.send_message(
                {kind: "channel", channel_id: 9, topic: "lunch"},
                "hi",
            ),
        ).rejects.toMatchObject({code: "CSRF_FAILED"});
        expect(on_end).toHaveBeenCalledExactlyOnceWith("session_lost");
    });

    it.each([
        ["ends the session of another user", ok({user_id: 8}), 1],
        ["keeps the session of the same user", ok({user_id: 11}), 0],
        ["ends the session when signed out", signed_out_reply, 1],
    ])("%s when the page is shown again", async (_name, reply, ends) => {
        const server = stub_server({
            "POST /register": [[200, register_payload()]],
            "GET /users/me": [reply],
        });
        const on_end = vi.fn();
        const session = await start_session(account, {on_end});
        document.dispatchEvent(new Event("visibilitychange"));
        await vi.waitFor(() => {
            expect(server.calls()).toContain("GET /users/me");
        });
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        expect(on_end).toHaveBeenCalledTimes(ends);
        void session.stop();
    });

    it("shows a spectator what anyone may see, without events", async () => {
        save_spectator_setting("color_scheme", 2);
        const server = stub_server({
            "POST /register": [[200, spectator_payload()]],
            "GET /messages": [[401, {result: "error", msg: "", code: "UNAUTHORIZED"}]],
        });
        const on_end = vi.fn();
        const session = await start_session(account, {may_spectate: true, on_end});
        const {state, actions, connection} = session.context;
        expect(session.context.account.is_spectator).toBe(true);
        expect(state.is_spectator).toBe(true);
        expect(read_user_setting(state.settings_data, "color_scheme", z.number())).toBe(2);
        expect(connection.status()).toEqual({kind: "connected"});
        expect(connection.reload_pending()).toBe(false);
        session.context.on_received_messages(vi.fn())();
        connection.retry_now();
        connection.reload();
        // The page tells what the menus show.
        expect(server.calls()).toEqual(["POST /register", "GET /zulip-web-app"]);

        actions.set_spectator_setting("color_scheme", 3);
        flush();
        expect(read_user_setting(state.settings_data, "color_scheme", z.number())).toBe(3);
        expect(load_spectator_settings()).toEqual({color_scheme: 3});
        actions.set_spectator_setting("default_language", "de");
        flush();
        expect(state.user_settings.default_language).toBe("de");

        // What the server refuses without an account asks to log in,
        // and goes on.
        expect(login_prompt()).toBeUndefined();
        await expect(
            get_messages({
                account: session.context.account,
                narrow: [],
                anchor: "newest",
                num_before: 1,
                num_after: 0,
            }),
        ).rejects.toMatchObject({http_status: 401});
        flush();
        expect(login_prompt()).toEqual({});
        close_login_prompt();
        expect(on_end).not.toHaveBeenCalled();

        // The dialog does not outlive the session.
        open_login_prompt();
        actions.log_in();
        flush();
        expect(login_prompt()).toBeUndefined();
        expect(on_end).toHaveBeenCalledExactlyOnceWith("log_in");
        await session.stop();
    });

    it("counts as signed out what anyone may see, unless asked for it", async () => {
        window.location.hash = "#narrow/is/starred";
        stub_server({"POST /register": [[200, spectator_payload()]]});
        await expect(start_session(account, {on_end: vi.fn()})).rejects.toMatchObject({
            http_status: 401,
        });
        // Where to go after logging in.
        expect(window.location.hash).toBe("#narrow/is/starred");
        expect(login_prompt()).toBeUndefined();
        window.location.hash = "";
    });

    it("ends the session when the organization is deactivated", async () => {
        const server = stub_server({
            "POST /register": [[200, register_payload()]],
            "GET /events": [
                events(
                    {type: "realm", op: "deactivated", realm_id: 2, id: 0},
                    {type: "realm", op: "update", property: "name", value: "Gone", id: 1},
                ),
            ],
            "DELETE /events": [ok()],
        });
        const on_end = vi.fn();
        const session = await start_session(account, {on_end});
        await vi.waitFor(() => {
            expect(on_end).toHaveBeenCalledWith("realm_deactivated");
        });
        // No more polls, and the rest of the batch is not applied.
        expect(server.params("GET /events")).toHaveLength(1);
        expect(session.context.state.realm.realm_name).toBe("Zulip Dev");
        await vi.waitFor(() => {
            expect(server.params("DELETE /events")).toEqual([{queue_id: "1764500000:1"}]);
        });
        void session.stop();
        expect(on_end).toHaveBeenCalledTimes(1);
    });

    it("rejects with the ApiError when register fails", async () => {
        stub_server({
            "POST /register": [
                [401, {result: "error", msg: "", code: "UNAUTHORIZED"}],
                [502, {}],
            ],
        });
        const on_end = vi.fn();
        await expect(start_session(account, {on_end})).rejects.toMatchObject({
            name: "ApiError",
            http_status: 401,
        });
        await expect(start_session(account, {on_end})).rejects.toMatchObject({http_status: 502});
        expect(on_end).not.toHaveBeenCalled();
    });

    it("rejects a server older than the minimum, and deletes its queue", async () => {
        const server = stub_server({
            "POST /register": [
                [200, register_payload({zulip_feature_level: min_zulip_feature_level - 1})],
            ],
            "DELETE /events": [ok()],
        });
        await expect(start_session(account, {on_end: vi.fn()})).rejects.toBeInstanceOf(
            UnsupportedServerError,
        );
        await vi.waitFor(() => {
            expect(server.params("DELETE /events")).toEqual([{queue_id: "1764500000:1"}]);
        });
    });

    it("learns more about the server from its own page", async () => {
        const page_params = JSON.stringify({warn_no_email: true});
        const page: Page = {
            html: `<!doctype html><div id="page-params" data-params='${page_params}'></div>`,
        };
        stub_server({
            "POST /register": [
                [200, register_payload()],
                [200, spectator_payload()],
            ],
            "GET /zulip-web-app": [page, page],
        });
        vi.useFakeTimers();
        const session = await start_session(account, {on_end: vi.fn()});
        expect(session.context.state.page_params.warn_no_email).toBe(false);
        // The page waits for the first conversation.
        await vi.advanceTimersByTimeAsync(FIRST_NARROW_WAIT_MS);
        await session.terms_accepted;
        flush();
        expect(session.context.state.page_params.warn_no_email).toBe(true);
        void session.stop();

        localStorage.clear();
        const visit = await start_session(account, {may_spectate: true, on_end: vi.fn()});
        await vi.advanceTimersByTimeAsync(0);
        flush();
        expect(visit.context.state.page_params.warn_no_email).toBe(true);
        void visit.stop();
    });

    it("opens the terms of service to who has yet to accept them", async () => {
        stub_server({
            "POST /register": [[200, register_payload()]],
            "GET /zulip-web-app": [
                {html: "<!doctype html><form action='/accounts/accept_terms/'></form>"},
            ],
        });
        vi.useFakeTimers();
        const session = await start_session(account, {on_end: vi.fn()});
        const on_accepted = vi.fn();
        void (async () => {
            await session.terms_accepted;
            on_accepted();
        })();
        await vi.advanceTimersByTimeAsync(FIRST_NARROW_WAIT_MS);
        expect(leave_for_page).toHaveBeenCalledExactlyOnceWith("/accounts/accept_terms/");
        expect(on_accepted).not.toHaveBeenCalled();
        void session.stop();
    });

    it("keeps the drafts of a user who syncs them on the server", async () => {
        const server = stub_server({
            "POST /register": [[200, register_payload()]],
            "POST /drafts": [ok({ids: [7]})],
            "PATCH /drafts/7": [ok()],
            "DELETE /drafts/7": [ok()],
        });
        vi.useFakeTimers();
        const session = await start_session(account, {on_end: vi.fn()});
        const drafts = compose_drafts(session.context.state);
        const draft: Draft = {
            kind: "channel",
            channel_id: 9,
            topic: "lunch",
            content: "Soup?",
            updated_at: Date.now(),
            is_sending_saving: false,
        };
        const id = drafts.add(draft);
        await vi.advanceTimersByTimeAsync(draft_sync_delay_ms);
        expect(server.calls()).toContain("POST /drafts");
        drafts.edit(id, {...draft, content: "Soup or salad?"});
        await vi.advanceTimersByTimeAsync(draft_sync_delay_ms);
        expect(server.params("PATCH /drafts/7")[0]?.["draft"]).toContain("Soup or salad?");
        drafts.delete([id]);
        await vi.advanceTimersByTimeAsync(draft_sync_delay_ms);
        expect(server.calls()).toContain("DELETE /drafts/7");
        void session.stop();
    });

    it("polls again when the event of a sent message does not come", async () => {
        const server = stub_server({
            "POST /register": [[200, register_payload()]],
            "POST /messages": [ok({id: 42})],
        });
        vi.useFakeTimers();
        const session = await start_session(account, {on_end: vi.fn()});
        await session.context.actions.send_message({kind: "dm", user_ids: [8]}, "hi");
        const polls = server.params("GET /events").length;
        await vi.advanceTimersByTimeAsync(SENT_EVENT_TIMEOUT_MS);
        expect(server.params("GET /events")).toHaveLength(polls + 1);
        void session.stop();
    });

    it("keeps the compose box on the topic that someone moves", async () => {
        const {promise: poll, resolve: send_events} = Promise.withResolvers<[number, unknown]>();
        stub_server({"POST /register": [[200, register_payload()]], "GET /events": [poll]});
        const session = await start_session(account, {on_end: vi.fn()});
        const compose = compose_controller(session.context.state);
        compose.start(
            {message_type: "channel", trigger: "reply_button", channel_id: 9, topic: "lunch"},
            undefined,
        );
        compose.set_content("Soup?");
        send_events(
            events({
                type: "update_message",
                user_id: 8,
                edit_timestamp: 1_764_600_000,
                message_id: 30,
                message_ids: [30],
                flags: [],
                rendering_only: false,
                stream_id: 9,
                new_stream_id: 10,
                orig_subject: "lunch",
                subject: "brunch",
                propagate_mode: "change_all",
                id: 0,
            }),
        );
        await vi.waitFor(() => {
            expect(compose.snapshot().recipient).toEqual({
                kind: "channel",
                channel_id: 10,
                topic: "brunch",
            });
        });
        void session.stop();
    });

    it("asks the server what the client cannot tell after an event", async () => {
        const {promise: poll, resolve: send_events} = Promise.withResolvers<[number, unknown]>();
        const found = (messages: Record<string, unknown>[]): Reply =>
            ok({messages, found_oldest: true, found_newest: true});
        const server = stub_server({
            "POST /register": [[200, register_payload()]],
            "GET /messages": [
                found([{...server_private_message({id: 35}), flags: ["read"]}]),
                found([]),
                found([{...server_private_message({id: 31}), flags: ["read"]}]),
            ],
            "GET /messages/matches_narrow": [
                ok({
                    messages: {
                        "41": {match_content: "<p>Hello</p>", match_subject: "lunch"},
                    },
                }),
            ],
            "GET /events": [poll],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        const {state, actions} = session.context;
        const search: Narrow = {
            kind: "filter",
            terms: [{operator: "search", operand: "hello", negated: false}],
        };
        await actions.load_narrow({kind: "dm", user_ids: [8]});
        await actions.load_narrow(search);
        flush();
        expect(state.recent_dm_conversations["8"]).toBe(35);
        send_events(
            events(
                {type: "message", message: server_stream_message({id: 41}), flags: [], id: 0},
                {type: "delete_message", message_type: "private", message_ids: [35], id: 1},
            ),
        );
        // Whether a search finds the new message, and the newest
        // message left in the conversation.
        await vi.waitFor(() => {
            expect(state.narrows[narrow_key(search)]?.message_ids).toEqual([41]);
            expect(state.recent_dm_conversations["8"]).toBe(31);
        });
        expect(server.params("GET /messages/matches_narrow")[0]).toMatchObject({msg_ids: "[41]"});
        void session.stop();
    });

    it("ends the session when it registers again signed out", async () => {
        stub_server({
            "POST /register": [
                [200, register_payload()],
                [200, spectator_payload()],
            ],
            "GET /events": [[400, {result: "error", msg: "", code: "BAD_EVENT_QUEUE_ID"}]],
        });
        const on_end = vi.fn();
        const session = await start_session(account, {on_end});
        await vi.waitFor(() => {
            expect(on_end).toHaveBeenCalledExactlyOnceWith("session_lost");
        });
        await session.stop();
    });

    it("offers to load the new app after the server restarted", async () => {
        stub_server({
            "POST /register": [
                [200, register_payload()],
                [200, register_payload()],
            ],
            "GET /events": [[400, {result: "error", msg: "", code: "BAD_EVENT_QUEUE_ID"}]],
        });
        vi.mocked(is_app_outdated).mockResolvedValue(true);
        const session = await start_session(account, {on_end: vi.fn()});
        await vi.waitFor(() => {
            expect(session.context.connection.reload_pending()).toBe(true);
        });
        void session.stop();
    });

    it("sends messages with the queue id and a local id", async () => {
        const server = stub_server({
            "POST /register": [[200, register_payload()]],
            "POST /messages": [ok({id: 42})],
        });
        const session = await start_session(account, {on_end: vi.fn()});
        await session.context.actions.send_message({kind: "dm", user_ids: [8]}, "hi");
        expect(server.params("POST /messages")[0]).toMatchObject({
            queue_id: "1764500000:1",
            local_id: "40.01",
        });
        expect(session.context.state.messages[42]?.is_local_echo).toBe(false);
        void session.stop();
    });

    it("logs out", async () => {
        const server = stub_server({
            "POST /register": [[200, register_payload()]],
            "DELETE /events": [[400, {result: "error", msg: "", code: "BAD_EVENT_QUEUE_ID"}]],
        });
        const on_end = vi.fn();
        const session = await start_session(account, {on_end});
        session.context.actions.log_out();
        expect(on_end).toHaveBeenCalledWith("log_out");
        void session.stop();
        await vi.waitFor(() => {
            expect(server.calls()).toContain("DELETE /events");
        });
    });
});
