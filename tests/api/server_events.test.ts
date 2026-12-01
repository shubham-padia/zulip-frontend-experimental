import {afterEach, describe, expect, it, vi} from "vitest";

import {delete_queue, get_events, parse_events} from "../../src/api/server_events.ts";
import {
    requests_of,
    server_stream_message,
    server_subscription,
    server_user,
    stub_fetch_sequence,
    success,
} from "../fixtures/server_payloads.ts";

const account = {email: "iago@zulip.com", api_key: "abcd1234"};

afterEach(() => {
    vi.unstubAllGlobals();
});

// One example of each handled event, as in zerver/openapi/zulip.yaml.
const handled_events = [
    {type: "heartbeat", id: 1},
    {type: "message", message: server_stream_message({id: 31}), flags: [], id: 2},
    {
        type: "update_message",
        user_id: 10,
        edit_timestamp: 1_594_825_451,
        message_id: 58,
        stream_name: "Verona",
        orig_content: "hello",
        orig_rendered_content: "<p>hello</p>",
        content: "new content",
        rendered_content: "<p>new content</p>",
        is_me_message: false,
        propagate_mode: "change_all",
        stream_id: 5,
        orig_subject: "test",
        subject: "new_topic",
        topic_links: [],
        message_ids: [57, 58],
        flags: [],
        rendering_only: false,
        id: 3,
    },
    {
        type: "delete_message",
        message_type: "stream",
        message_ids: [37],
        stream_id: 9,
        topic: "lunch",
        id: 4,
    },
    {
        type: "reaction",
        op: "add",
        user_id: 10,
        message_id: 32,
        emoji_name: "tada",
        emoji_code: "1f389",
        reaction_type: "unicode_emoji",
        id: 5,
    },
    {
        type: "update_message_flags",
        op: "add",
        operation: "add",
        flag: "read",
        messages: [],
        all: true,
        id: 6,
    },
    {
        type: "update_message_flags",
        op: "remove",
        operation: "remove",
        flag: "read",
        messages: [63],
        message_details: {"63": {type: "stream", stream_id: 22, topic: "lunch"}},
        all: false,
        id: 7,
    },
    {
        type: "subscription",
        op: "add",
        subscriptions: [server_subscription(9, "test", "#76ce90")],
        id: 8,
    },
    {type: "subscription", op: "remove", subscriptions: [{name: "test", stream_id: 9}], id: 9},
    {
        type: "subscription",
        op: "update",
        property: "pin_to_top",
        value: true,
        stream_id: 11,
        id: 10,
    },
    {
        op: "update",
        type: "stream",
        property: "invite_only",
        value: true,
        history_public_to_subscribers: true,
        is_web_public: false,
        stream_id: 11,
        name: "test",
        id: 11,
    },
    {type: "stream", op: "delete", streams: [{stream_id: 1}], stream_ids: [1], id: 12},
    {type: "realm_user", op: "add", person: server_user(38, "Foo", "foo@zulip.com"), id: 13},
    {
        type: "realm_user",
        op: "update",
        person: {avatar_source: "G", avatar_url: "/avatar/10", avatar_version: 3, user_id: 10},
        id: 14,
    },
    {type: "realm_user", op: "remove", person: {user_id: 35, full_name: "Foo Bot"}, id: 15},
    {type: "realm", op: "update", property: "name", value: "New name", id: 16},
    {
        type: "realm",
        op: "update_dict",
        property: "icon",
        data: {icon_url: "/user_avatars/2/realm/icon.png", icon_source: "U"},
        id: 17,
    },
];

describe("parse_events", () => {
    it("parses each handled event type", () => {
        const batch = parse_events(handled_events);
        expect(batch.events.map((event) => event.id)).toEqual(
            handled_events.map((event) => event.id),
        );
        expect(batch.last_event_id).toBe(17);
    });

    it("skips unknown and malformed events but counts their ids", () => {
        const batch = parse_events([
            {type: "presence", id: 20},
            {type: "typing", op: "start", id: 22},
            {type: "reaction", op: "add", id: 21},
            {type: "heartbeat", id: 19},
        ]);
        expect(batch.events).toEqual([{type: "heartbeat", id: 19}]);
        expect(batch.last_event_id).toBe(22);
    });

    it("has no last event id for an empty batch", () => {
        expect(parse_events([])).toEqual({
            last_event_id: undefined,
            events: [],
            raw_events: [],
        });
    });
});

describe("event queue requests", () => {
    it("polls the queue from the last event id", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({events: [{type: "heartbeat", id: 4}], queue_id: "q1"}),
        ]);
        const controller = new AbortController();
        const batch = await get_events({
            account,
            queue_id: "q1",
            last_event_id: 3,
            dont_block: false,
            signal: controller.signal,
        });
        expect(batch).toEqual({
            last_event_id: 4,
            events: [{type: "heartbeat", id: 4}],
            raw_events: [{type: "heartbeat", id: 4}],
        });
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "GET",
                path: "/events",
                params: {queue_id: "q1", last_event_id: "3", dont_block: "false"},
            },
        ]);
    });

    it("deletes the queue", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        await delete_queue(account, "q1");
        expect(requests_of(fetch_mock)).toEqual([
            {method: "DELETE", path: "/events", params: {queue_id: "q1"}},
        ]);
    });
});
