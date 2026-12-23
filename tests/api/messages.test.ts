import {afterEach, describe, expect, it, vi} from "vitest";

import {
    delete_message,
    get_channel_topics,
    get_message_history,
    get_message_location,
    get_messages,
    get_raw_message_content,
    move_time_limit_of,
    render_message,
    send_message,
    send_submessage,
    update_message,
    update_message_flags,
    update_message_flags_for_narrow,
    update_reaction,
} from "../../src/api/messages.ts";
import {
    requests_of,
    server_private_message,
    server_stream_message,
    stub_fetch_sequence,
    success,
} from "../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("get_messages", () => {
    it("asks for the messages that anyone may read as a spectator", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({
                anchor: 1,
                found_anchor: false,
                found_oldest: true,
                found_newest: true,
                history_limited: false,
                messages: [],
            }),
        ]);
        const topic_term = {operator: "topic", operand: "lunch", negated: false};
        await get_messages({
            account: {...account, is_spectator: true},
            narrow: [topic_term],
            anchor: "newest",
            num_before: 1,
            num_after: 0,
        });
        expect(JSON.parse(requests_of(fetch_mock)[0]!.params["narrow"]!)).toEqual([
            topic_term,
            {operator: "channels", operand: "web-public", negated: false},
        ]);
    });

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
            echo: {queue_id: "q1", local_id: "40.01"},
        });
        expect(response).toEqual({id: 42, automatic_new_visibility_policy: 2});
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
            echo: {queue_id: "q1", local_id: "40.02"},
        });
        expect(requests_of(fetch_mock)[0]!.params).toMatchObject({type: "direct", to: "[8,12]"});
    });
});

describe("flags, reactions and topics", () => {
    it("marks messages as read", async () => {
        const fetch_mock = stub_fetch_sequence([success({messages: [1, 2]})]);
        await update_message_flags({account, message_ids: [1, 2], op: "add", flag: "read"});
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

describe("get_message_location", () => {
    it("tells where a message is, and where it was", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({
                message: {
                    ...server_stream_message({id: 30}),
                    stream_id: 10,
                    subject: "dinner",
                    edit_history: [
                        {timestamp: 4, user_id: 8, prev_topic: "supper"},
                        {timestamp: 3, user_id: 8, prev_content: "Hi"},
                        {timestamp: 2, user_id: 8, prev_stream: 9, prev_topic: "lunch"},
                    ],
                },
            }),
        ]);
        expect(await get_message_location(account, 30)).toEqual({
            type: "stream",
            stream_id: 10,
            topic: "dinner",
            past_places: [
                {stream_id: 10, topic: "supper"},
                {stream_id: 9, topic: "lunch"},
            ],
        });
        expect(requests_of(fetch_mock)).toEqual([
            {method: "GET", path: "/messages/30", params: {allow_empty_topic_name: "true"}},
        ]);
    });

    it("tells who a direct message is between", async () => {
        stub_fetch_sequence([
            success({message: {type: "private", display_recipient: [{id: 8}, {id: 11}]}}),
        ]);
        expect(await get_message_location(account, 30)).toEqual({
            type: "private",
            user_ids: [8, 11],
        });
    });
});

describe("message actions", () => {
    it("fetches a message's Markdown", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({raw_content: "**Hello**", message: server_stream_message({id: 30})}),
        ]);
        expect(await get_raw_message_content(account, 30)).toBe("**Hello**");
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "GET",
                path: "/messages/30",
                params: {apply_markdown: "false", allow_empty_topic_name: "true"},
            },
        ]);
    });

    it("edits and moves messages, sending only the given fields", async () => {
        const fetch_mock = stub_fetch_sequence([success({detached_uploads: []}), success({})]);
        await update_message({account, message_id: 30, content: "Edited"});
        await update_message({
            account,
            message_id: 30,
            topic: "dinner",
            stream_id: 10,
            propagate_mode: "change_later",
            send_notification_to_old_thread: false,
            send_notification_to_new_thread: true,
        });
        expect(requests_of(fetch_mock)).toEqual([
            {method: "PATCH", path: "/messages/30", params: {content: "Edited"}},
            {
                method: "PATCH",
                path: "/messages/30",
                params: {
                    topic: "dinner",
                    stream_id: "10",
                    propagate_mode: "change_later",
                    send_notification_to_old_thread: "false",
                    send_notification_to_new_thread: "true",
                },
            },
        ]);
    });

    it("reads which messages may still move from a time limit error", async () => {
        const limit = {
            first_message_id_allowed_to_move: 123,
            total_messages_allowed_to_move: 2,
            total_messages_in_topic: 5,
        };
        stub_fetch_sequence([
            [
                400,
                {
                    result: "error",
                    code: "MOVE_MESSAGES_TIME_LIMIT_EXCEEDED",
                    msg: "You only have permission to move the 2/5 most recent messages in this topic.",
                    ...limit,
                },
            ],
            [400, {result: "error", code: "BAD_REQUEST", msg: "Invalid propagate_mode"}],
        ]);
        const errors: unknown[] = [];
        for (let i = 0; i < 2; i += 1) {
            try {
                await update_message({account, message_id: 30, topic: "dinner"});
            } catch (error) {
                errors.push(error);
            }
        }
        expect(errors.map((error) => move_time_limit_of(error))).toEqual([limit, undefined]);
        expect(move_time_limit_of(new Error("offline"))).toBeUndefined();
    });

    it("deletes a message", async () => {
        const fetch_mock = stub_fetch_sequence([success({})]);
        await delete_message(account, 30);
        expect(requests_of(fetch_mock)).toEqual([
            {method: "DELETE", path: "/messages/30", params: {}},
        ]);
    });

    it("stars and unstars messages", async () => {
        const fetch_mock = stub_fetch_sequence([success({messages: [30]})]);
        await update_message_flags({account, message_ids: [30], op: "remove", flag: "starred"});
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/messages/flags",
                params: {messages: "[30]", op: "remove", flag: "starred"},
            },
        ]);
    });

    it("marks a narrow's messages as unread from an anchor", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({
                processed_count: 3,
                updated_count: 2,
                first_processed_id: 30,
                last_processed_id: 32,
                found_oldest: false,
                found_newest: true,
                ignored_because_not_subscribed_channels: [],
            }),
        ]);
        const response = await update_message_flags_for_narrow({
            account,
            narrow: [{operator: "channel", operand: 9}],
            anchor: 30,
            include_anchor: true,
            num_after: 1000,
            op: "remove",
            flag: "read",
        });
        expect(response).toEqual({
            processed_count: 3,
            updated_count: 2,
            first_processed_id: 30,
            last_processed_id: 32,
            found_oldest: false,
            found_newest: true,
            ignored_because_not_subscribed_channels: [],
        });
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/messages/flags/narrow",
                params: {
                    narrow: '[{"operator":"channel","operand":9}]',
                    anchor: "30",
                    include_anchor: "true",
                    num_before: "0",
                    num_after: "1000",
                    op: "remove",
                    flag: "read",
                },
            },
        ]);
    });
});

describe("get_message_history", () => {
    it("fetches the versions of a message", async () => {
        const message_history = [
            {
                content: "Hello!",
                topic: "party",
                rendered_content: "<p>Hello!</p>",
                timestamp: 1_530_129_122,
                user_id: 5,
            },
            {
                topic: "party",
                content: "Howdy!",
                prev_content: "Hello!",
                rendered_content: "<p>Howdy!</p>",
                prev_rendered_content: "<p>Hello!</p>",
                content_html_diff: '<p><span class="highlight_text_inserted">Howdy!</span></p>',
                user_id: null,
                timestamp: 1_530_129_134,
            },
        ];
        const fetch_mock = stub_fetch_sequence([
            success({message_history}),
            success({message_history: []}),
        ]);
        expect(
            await get_message_history({account, message_id: 30, allow_empty_topic_name: true}),
        ).toEqual(
            message_history.map(
                ({content: _content, prev_rendered_content: _prev, ...entry}) => entry,
            ),
        );
        expect(
            await get_message_history({account, message_id: 31, allow_empty_topic_name: false}),
        ).toEqual([]);
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "GET",
                path: "/messages/30/history",
                params: {allow_empty_topic_name: "true"},
            },
            {method: "GET", path: "/messages/31/history", params: {}},
        ]);
    });
});
