import {afterEach, describe, expect, it, vi} from "vitest";

import {
    add_read_flag,
    get_channel_topics,
    get_messages,
    render_message,
    send_message,
    send_submessage,
    update_reaction,
} from "../../src/api/messages.ts";
import {
    requests_of,
    server_private_message,
    server_stream_message,
    stub_fetch_sequence,
    success,
} from "../fixtures/server_payloads.ts";

const account = {email: "iago@zulip.com", api_key: "abcd1234"};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("get_messages", () => {
    it("fetches a narrow and parses stream and direct messages", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({
                anchor: 10_000_000_000_000_000,
                found_anchor: false,
                found_oldest: true,
                found_newest: true,
                history_limited: false,
                messages: [
                    {...server_stream_message({id: 30}), flags: ["read"]},
                    {...server_private_message({id: 31, avatar_url: null}), flags: []},
                ],
            }),
        ]);
        const response = await get_messages({
            account,
            narrow: [{operator: "channel", operand: 9}],
            anchor: "newest",
            num_before: 100,
            num_after: 0,
        });
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "GET",
                path: "/messages",
                params: {
                    narrow: '[{"operator":"channel","operand":9}]',
                    anchor: "newest",
                    include_anchor: "false",
                    num_before: "100",
                    num_after: "0",
                    apply_markdown: "true",
                    client_gravatar: "false",
                    allow_empty_topic_name: "true",
                },
            },
        ]);
        expect(response.found_oldest).toBe(true);
        expect(response.messages[0]).toMatchObject({
            id: 30,
            type: "stream",
            stream_id: 9,
            subject: "lunch",
            flags: ["read"],
        });
        expect(response.messages[0]).not.toHaveProperty("client");
        expect(response.messages[1]).toMatchObject({
            id: 31,
            type: "private",
            avatar_url: null,
            display_recipient: [
                {id: 11, email: "iago@zulip.com", full_name: "Iago"},
                {id: 8, email: "hamlet@zulip.com", full_name: "King Hamlet"},
            ],
        });
    });

    it("rejects a message without its flags", async () => {
        stub_fetch_sequence([
            success({
                found_oldest: true,
                found_newest: true,
                messages: [server_stream_message({id: 1})],
            }),
        ]);
        await expect(
            get_messages({account, narrow: [], anchor: 5, num_before: 1, num_after: 0}),
        ).rejects.toThrow();
    });
});

describe("send_message", () => {
    it("sends a channel message with the queue and local ids", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({id: 42, automatic_new_visibility_policy: 2}),
        ]);
        const response = await send_message({
            account,
            to: {type: "stream", stream_id: 9, topic: "lunch"},
            content: "Hello",
            queue_id: "q1",
            local_id: "40.01",
        });
        expect(response).toEqual({id: 42});
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/messages",
                params: {
                    type: "stream",
                    to: "9",
                    topic: "lunch",
                    content: "Hello",
                    queue_id: "q1",
                    local_id: "40.01",
                    read_by_sender: "true",
                },
            },
        ]);
    });

    it("sends a direct message to user ids", async () => {
        const fetch_mock = stub_fetch_sequence([success({id: 43})]);
        await send_message({
            account,
            to: {type: "private", user_ids: [8, 12]},
            content: "Hi",
            queue_id: "q1",
            local_id: "40.02",
        });
        expect(requests_of(fetch_mock)[0]!.params).toMatchObject({type: "direct", to: "[8,12]"});
    });
});

describe("flags, reactions and topics", () => {
    it("marks messages as read", async () => {
        const fetch_mock = stub_fetch_sequence([success({messages: [1, 2]})]);
        await add_read_flag(account, [1, 2]);
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/messages/flags",
                params: {messages: "[1,2]", op: "add", flag: "read"},
            },
        ]);
    });

    it("adds and removes reactions", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const reaction = {
            message_id: 30,
            emoji_name: "tada",
            emoji_code: "1f389",
            reaction_type: "unicode_emoji",
        };
        await update_reaction({account, op: "add", ...reaction});
        await update_reaction({account, op: "remove", ...reaction});
        const params = {emoji_name: "tada", emoji_code: "1f389", reaction_type: "unicode_emoji"};
        expect(requests_of(fetch_mock)).toEqual([
            {method: "POST", path: "/messages/30/reactions", params},
            {method: "DELETE", path: "/messages/30/reactions", params},
        ]);
    });

    it("sends a widget's event as a submessage", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        await send_submessage({account, message_id: 30, content: '{"type":"vote"}'});
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/submessage",
                params: {message_id: "30", msg_type: "widget", content: '{"type":"vote"}'},
            },
        ]);
    });

    it("fetches a channel's topics", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({
                topics: [
                    {name: "lunch", max_id: 30},
                    {name: "", max_id: 12},
                ],
            }),
        ]);
        expect(await get_channel_topics(account, 9)).toEqual([
            {name: "lunch", max_id: 30},
            {name: "", max_id: 12},
        ]);
        expect(requests_of(fetch_mock)).toEqual([
            {method: "GET", path: "/users/me/9/topics", params: {allow_empty_topic_name: "true"}},
        ]);
    });
});

describe("render_message", () => {
    it("returns the rendered HTML", async () => {
        const fetch_mock = stub_fetch_sequence([success({rendered: "<p><strong>hi</strong></p>"})]);
        expect(await render_message(account, "**hi**")).toBe("<p><strong>hi</strong></p>");
        expect(requests_of(fetch_mock)).toEqual([
            {method: "POST", path: "/messages/render", params: {content: "**hi**"}},
        ]);
    });
});
