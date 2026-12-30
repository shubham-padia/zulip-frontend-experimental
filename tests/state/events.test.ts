import {describe, expect, it} from "vitest";

import type {ServerEvent} from "../../src/api/server_events.ts";
import {server_event_schema} from "../../src/api/server_events.ts";
import type {EventEffects} from "../../src/state/events.ts";
import {apply_events} from "../../src/state/events.ts";
import {narrow_key} from "../../src/state/narrow_key.ts";
import type {AppState} from "../../src/state/types.ts";
import {is_message_editing} from "../../src/state/typing.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_folder} from "../fixtures/example_channel_folder.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";
import {
    server_private_message,
    server_stream_message,
    server_subscription,
    server_user,
} from "../fixtures/server_payloads.ts";

function loaded(
    message_ids: number[],
    found_newest = true,
    found_oldest = false,
): AppState["narrows"][string] {
    return {message_ids, found_oldest, found_newest, loading: false, failed: false};
}

function apply(state: AppState, ...raw_events: Record<string, unknown>[]): EventEffects {
    const events: ServerEvent[] = raw_events.map((raw_event, index) =>
        server_event_schema.parse({id: index, ...raw_event}),
    );
    return apply_events(state, events);
}

function message_event(
    message: Record<string, unknown>,
    flags: string[] = [],
    local_message_id?: string,
): Record<string, unknown> {
    return {
        type: "message",
        message,
        flags,
        ...(local_message_id !== undefined && {local_message_id}),
    };
}

describe("message events", () => {
    it("keeps when a message was last edited and moved", () => {
        const state = make_app_state();
        apply(
            state,
            message_event(
                server_stream_message({
                    id: 41,
                    last_edit_timestamp: 1_764_500_100,
                    last_moved_timestamp: 1_764_500_200,
                }),
            ),
        );
        expect(state.messages[41]).toMatchObject({
            last_edit_timestamp: 1_764_500_100,
            last_moved_timestamp: 1_764_500_200,
        });
    });

    it("adds a message to each loaded narrow it belongs to", () => {
        const state = make_app_state({
            messages: {
                5: make_channel_message({id: 5, topic: "lunch"}),
            },
            narrows: {
                combined_feed: loaded([5]),
                "channel:9": loaded([5]),
                "topic:9:lunch": loaded([5]),
                "topic:9:dinner": loaded([], true, true),
                "channel:10": loaded([]),
                "dm:8": loaded([4], false),
                "topic:9:breakfast": {
                    message_ids: [],
                    found_oldest: false,
                    found_newest: false,
                    loading: true,
                    failed: false,
                },
            },
        });
        apply(state, message_event(server_stream_message({id: 41, subject: "LUNCH"})));
        expect(state.messages[41]).toMatchObject({
            id: 41,
            type: "stream",
            stream_id: 9,
            topic: "LUNCH",
            avatar_url: "/avatar/8",
            is_read: false,
            is_local_echo: false,
        });
        expect(state.narrows).toEqual({
            combined_feed: loaded([5, 41]),
            "channel:9": loaded([5, 41]),
            "topic:9:lunch": loaded([5, 41]),
            "topic:9:dinner": loaded([], true, true),
            "channel:10": loaded([]),
            "dm:8": loaded([4], false),
            "topic:9:breakfast": {
                message_ids: [],
                found_oldest: false,
                found_newest: false,
                loading: true,
                failed: false,
            },
        });
    });

    it("leaves a narrow alone when the message is beyond what it loaded", () => {
        const state = make_app_state({narrows: {"channel:9": loaded([5], false)}});
        apply(state, message_event(server_stream_message({id: 41})));
        expect(state.narrows["channel:9"]?.message_ids).toEqual([5]);
    });

    it("tracks the newest message of each topic, newest topic first", () => {
        const state = make_app_state({
            topics: {
                9: [
                    {topic: "lunch", max_message_id: 3},
                    {topic: "dinner", max_message_id: 2},
                ],
                10: [],
            },
        });
        apply(
            state,
            message_event(server_stream_message({id: 41, subject: "Dinner"}), ["read"]),
            message_event(server_stream_message({id: 42, subject: "tea"}), ["read"]),
            message_event(server_stream_message({id: 2, subject: "LUNCH"}), ["read"]),
            message_event(server_stream_message({id: 43, subject: "elsewhere", stream_id: 99}), [
                "read",
            ]),
        );
        expect(state.topics[9]).toEqual([
            {topic: "tea", max_message_id: 42},
            {topic: "Dinner", max_message_id: 41},
            {topic: "lunch", max_message_id: 3},
        ]);
        expect(state.topics[99]).toBeUndefined();
    });

    it("records the newest message of each direct message conversation", () => {
        const state = make_app_state({recent_dm_conversations: {"8": 50}});
        apply(state, message_event(server_private_message({id: 41})));
        expect(state.recent_dm_conversations).toEqual({"8": 50});
        apply(state, message_event(server_private_message({id: 51})));
        expect(state.recent_dm_conversations).toEqual({"8": 51});
        apply(
            state,
            message_event(
                server_private_message({
                    id: 52,
                    display_recipient: [
                        {
                            id: 11,
                            email: "iago@zulip.com",
                            full_name: "Iago",
                            is_mirror_dummy: false,
                        },
                    ],
                }),
            ),
        );
        expect(state.recent_dm_conversations).toEqual({"8": 51, "11": 52});
    });

    it("records unread messages with their channel and topic", () => {
        const state = make_app_state();
        apply(
            state,
            message_event(server_stream_message({id: 41}), ["mentioned"]),
            message_event(server_private_message({id: 42})),
            message_event(server_stream_message({id: 43}), [
                "read",
                "starred",
                "hide_link_previews",
                "collapsed",
            ]),
            message_event(server_stream_message({id: 44, is_me_message: true}), [
                "read",
                "stream_wildcard_mentioned",
            ]),
            message_event(server_stream_message({id: 45}), ["read", "topic_wildcard_mentioned"]),
        );
        expect(state.unread_message_ids).toEqual({41: true, 42: true});
        expect(state.unread_channel_messages).toEqual({41: {stream_id: 9, topic: "lunch"}});
        expect(state.unread_direct_messages).toEqual({42: "8"});
        expect(state.unread_direct_message_counts).toEqual({"8": 1});
        expect(state.messages[41]).toMatchObject({is_mentioned: true, is_mentioned_directly: true});
        expect(state.messages[42]).toMatchObject({type: "private", recipient_ids: [8, 11]});
        expect(state.messages[43]).toMatchObject({
            is_read: true,
            is_starred: true,
            hide_link_previews: true,
            is_collapsed: true,
        });
        expect(state.messages[44]).toMatchObject({
            is_mentioned: true,
            is_stream_wildcard_mentioned: true,
            is_topic_wildcard_mentioned: false,
            is_mentioned_directly: false,
            is_me_message: true,
        });
        expect(state.messages[45]).toMatchObject({
            is_mentioned: true,
            is_stream_wildcard_mentioned: false,
            is_topic_wildcard_mentioned: true,
            is_mentioned_directly: false,
            is_me_message: false,
        });
    });

    it("reports received messages for notifications", () => {
        const effects = apply(
            make_app_state(),
            message_event(server_stream_message({id: 41})),
            message_event(server_private_message({id: 42}), ["read"]),
        );
        expect(effects.received_message_ids).toEqual([41, 42]);
    });

    it("records alert words", () => {
        const state = make_app_state();
        apply(
            state,
            message_event(server_stream_message({id: 41}), ["has_alert_word"]),
            message_event(server_stream_message({id: 42})),
        );
        expect(state.messages[41]?.has_alert_word).toBe(true);
        expect(state.messages[42]?.has_alert_word).toBe(false);
    });

    it("replaces the local echo of a message sent by this client", () => {
        const state = make_app_state({
            messages: {
                40.01: make_channel_message({id: 40.01, is_local_echo: true, content: "<p>hi</p>"}),
            },
            narrows: {"channel:9": loaded([5, 40.01])},
        });
        apply(
            state,
            message_event(
                server_stream_message({id: 41, content: "<p>hi!</p>"}),
                ["read"],
                "40.01",
            ),
        );
        expect(Object.keys(state.messages)).toEqual(["41"]);
        expect(state.messages[41]?.content).toBe("<p>hi!</p>");
        expect(state.narrows["channel:9"]?.message_ids).toEqual([5, 41]);
    });

    it("updates a sent message the send response already confirmed", () => {
        const state = make_app_state({
            messages: {41: make_channel_message({id: 41, content: "<p>hi</p>"})},
            narrows: {"channel:9": loaded([5, 41])},
        });
        apply(
            state,
            message_event(
                server_stream_message({id: 41, content: "<p>hi!</p>"}),
                ["read"],
                "40.01",
            ),
        );
        expect(state.messages[41]?.content).toBe("<p>hi!</p>");
        expect(state.narrows["channel:9"]?.message_ids).toEqual([5, 41]);
    });
});

describe("update_message events", () => {
    const edit = {
        type: "update_message",
        user_id: 8,
        edit_timestamp: 1_764_600_000,
        message_id: 5,
        message_ids: [5],
        flags: ["read", "mentioned"],
        rendering_only: false,
        rendered_content: "<p>edited</p>",
        content: "edited",
    };

    it("updates a message's content, edit time and mention", () => {
        const state = make_app_state({messages: {5: make_channel_message({id: 5})}});
        apply(state, edit);
        expect(state.messages[5]).toMatchObject({
            content: "<p>edited</p>",
            last_edit_timestamp: 1_764_600_000,
            is_mentioned: true,
        });
    });

    it("updates the mentions view after an edit", () => {
        const state = make_app_state({
            messages: {5: make_channel_message({id: 5})},
            narrows: {mentions: loaded([], true, true)},
        });
        apply(state, edit);
        expect(state.narrows["mentions"]?.message_ids).toEqual([5]);
        apply(state, {...edit, flags: ["read"]});
        expect(state.narrows["mentions"]?.message_ids).toEqual([]);
    });

    it("updates wildcard mentions and /me from an edit", () => {
        const state = make_app_state({messages: {5: make_channel_message({id: 5})}});
        apply(state, {
            ...edit,
            flags: ["read", "topic_wildcard_mentioned"],
            is_me_message: true,
        });
        expect(state.messages[5]).toMatchObject({
            is_mentioned: true,
            is_stream_wildcard_mentioned: false,
            is_topic_wildcard_mentioned: true,
            is_me_message: true,
        });
        apply(state, {...edit, flags: ["stream_wildcard_mentioned"]});
        expect(state.messages[5]).toMatchObject({
            is_stream_wildcard_mentioned: true,
            is_topic_wildcard_mentioned: false,
            is_me_message: true,
        });
    });

    it("reports edited messages for notifications, if loaded", () => {
        const state = make_app_state({messages: {5: make_channel_message({id: 5})}});
        expect(apply(state, edit).received_message_ids).toEqual([5]);
        expect(
            apply(state, {...edit, message_id: 6, message_ids: [6]}).received_message_ids,
        ).toEqual([]);
        const {rendered_content: _, content: __, ...flags_only} = edit;
        expect(apply(state, flags_only).received_message_ids).toEqual([]);
    });

    it("updates direct mentions and alert words from an edit", () => {
        const state = make_app_state({messages: {5: make_channel_message({id: 5})}});
        apply(state, {...edit, flags: ["mentioned", "has_alert_word"]});
        expect(state.messages[5]).toMatchObject({
            is_mentioned_directly: true,
            has_alert_word: true,
        });
        apply(state, {...edit, flags: ["read"]});
        expect(state.messages[5]).toMatchObject({
            is_mentioned_directly: false,
            has_alert_word: false,
        });
    });

    it("does not mark a rendering-only update as an edit", () => {
        const state = make_app_state({messages: {5: make_channel_message({id: 5})}});
        apply(state, {...edit, rendering_only: true, flags: []});
        expect(state.messages[5]).toMatchObject({
            content: "<p>edited</p>",
            last_edit_timestamp: undefined,
            is_mentioned: false,
        });
    });

    it("counts wildcard mentions only where the combined feed shows them", () => {
        const state = make_app_state({
            channels: {
                9: make_channel({stream_id: 9, name: "Denmark"}),
                10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
            },
            user_topics: make_user_topics({9: {muted: "muted"}, 10: {loud: "unmuted"}}),
        });
        apply(
            state,
            message_event(server_stream_message({id: 51, subject: "lunch"}), [
                "stream_wildcard_mentioned",
            ]),
            message_event(server_stream_message({id: 52, subject: "muted"}), [
                "topic_wildcard_mentioned",
            ]),
            message_event(server_stream_message({id: 53, stream_id: 10, subject: "plays"}), [
                "stream_wildcard_mentioned",
            ]),
            message_event(server_stream_message({id: 54, stream_id: 10, subject: "loud"}), [
                "stream_wildcard_mentioned",
            ]),
            // A personal mention counts anywhere.
            message_event(server_stream_message({id: 55, subject: "muted"}), [
                "mentioned",
                "topic_wildcard_mentioned",
            ]),
            message_event(server_private_message({id: 56}), ["stream_wildcard_mentioned"]),
        );
        expect(state.unread_mention_ids).toEqual({51: true, 54: true, 55: true, 56: true});
        // An edit that adds a wildcard mention in a muted topic.
        apply(state, {
            ...edit,
            message_id: 52,
            message_ids: [52],
            flags: ["topic_wildcard_mentioned"],
        });
        expect(state.unread_mention_ids).toEqual({51: true, 54: true, 55: true, 56: true});
    });

    it("adds and removes the unread mention of an edited unread message", () => {
        const state = make_app_state({
            unread_message_ids: {5: true, 6: true},
            unread_channel_messages: {
                5: {stream_id: 9, topic: "lunch"},
                6: {stream_id: 9, topic: "lunch"},
            },
            unread_mention_ids: {6: true},
        });
        apply(state, {...edit, flags: ["mentioned"]});
        expect(state.unread_mention_ids).toEqual({5: true, 6: true});
        apply(state, {...edit, message_id: 6, message_ids: [6], flags: []});
        expect(state.unread_mention_ids).toEqual({5: true});
        // A read message has no unread mention.
        apply(state, {...edit, message_id: 7, message_ids: [7], flags: ["read", "mentioned"]});
        expect(state.unread_mention_ids).toEqual({5: true});
    });

    it("ignores edits of messages that are not loaded", () => {
        const state = make_app_state();
        apply(state, edit);
        expect(state.messages).toEqual({});
    });

    function moved_state(): AppState {
        return make_app_state({
            messages: {
                5: make_channel_message({id: 5, topic: "lunch"}),
                6: make_channel_message({id: 6, topic: "lunch"}),
                7: make_channel_message({id: 7, topic: "lunch"}),
            },
            topics: {
                9: [
                    {topic: "lunch", max_message_id: 7},
                    {topic: "dinner", max_message_id: 4},
                ],
                10: [],
            },
            narrows: {
                "channel:9": loaded([5, 6, 7]),
                "topic:9:lunch": loaded([5, 6, 7]),
                "topic:9:dinner": loaded([4]),
                "topic:10:lunch": loaded([], true, true),
                // Not a key narrow_key() makes, so never matched.
                "search:lunch": loaded([]),
            },
            unread_message_ids: {6: true, 8: true},
            unread_channel_messages: {
                6: {stream_id: 9, topic: "lunch"},
                8: {stream_id: 9, topic: "lunch"},
            },
        });
    }

    const move = {
        type: "update_message",
        user_id: 8,
        edit_timestamp: 1_764_600_000,
        message_id: 6,
        flags: [],
        rendering_only: false,
        stream_id: 9,
        orig_subject: "lunch",
        topic_links: [],
    };

    it("marks moved messages, but not for resolving their topic", () => {
        const state = moved_state();
        apply(state, {
            ...move,
            subject: "✔ lunch",
            propagate_mode: "change_all",
            message_ids: [5, 6, 7],
        });
        expect(state.messages[6]!.last_moved_timestamp).toBeUndefined();
        apply(state, {
            ...move,
            orig_subject: "✔ lunch",
            subject: "lunch",
            propagate_mode: "change_all",
            message_ids: [5, 6, 7],
        });
        expect(state.messages[6]!.last_moved_timestamp).toBeUndefined();
        apply(state, {...move, subject: "dinner", propagate_mode: "change_one", message_ids: [6]});
        expect(state.messages[6]!.last_moved_timestamp).toBe(1_764_600_000);
        expect(state.messages[5]!.last_moved_timestamp).toBeUndefined();
        expect(state.messages[6]!.last_edit_timestamp).toBeUndefined();
        apply(state, {
            ...move,
            edit_timestamp: 1_764_600_100,
            orig_subject: "dinner",
            new_stream_id: 10,
            propagate_mode: "change_one",
            message_ids: [6],
        });
        expect(state.messages[6]!.last_moved_timestamp).toBe(1_764_600_100);
    });

    it("keeps the links of the messages' topic, as the server makes them", () => {
        const state = moved_state();
        const link = {text: "#D123", url: "https://example.com/123"};
        apply(state, message_event(server_stream_message({id: 20, topic_links: [link]})));
        expect(state.messages[20]).toMatchObject({topic_links: [link], is_historical: false});
        apply(state, {
            ...move,
            subject: "#D123 lunch",
            topic_links: [link],
            propagate_mode: "change_one",
            message_ids: [6],
        });
        expect(state.messages[6]).toMatchObject({topic: "#D123 lunch", topic_links: [link]});
        apply(state, {
            ...move,
            orig_subject: "#D123 lunch",
            subject: "dinner",
            topic_links: [],
            propagate_mode: "change_one",
            message_ids: [6],
        });
        expect(state.messages[6]).toMatchObject({topic: "dinner", topic_links: []});
    });

    it("keeps the objects of unread messages it moves", () => {
        const state = moved_state();
        const unread = state.unread_channel_messages[6];
        apply(state, {...move, subject: "dinner", propagate_mode: "change_one", message_ids: [6]});
        expect(state.unread_channel_messages[6]).toBe(unread);
        expect(unread).toEqual({stream_id: 9, topic: "dinner"});
        // A message event for a message already known as unread.
        apply(state, message_event(server_stream_message({id: 6, subject: "tea"})));
        expect(state.unread_channel_messages[6]).toBe(unread);
        expect(unread).toEqual({stream_id: 9, topic: "tea"});
    });

    it("renames a whole topic", () => {
        const state = moved_state();
        const effects = apply(state, {
            ...move,
            subject: "dinner",
            propagate_mode: "change_all",
            message_ids: [5, 6, 7, 8],
        });
        expect(state.messages[6]).toMatchObject({stream_id: 9, topic: "dinner"});
        expect(state.topics[9]).toEqual([{topic: "dinner", max_message_id: 8}]);
        expect(state.unread_channel_messages).toEqual({
            6: {stream_id: 9, topic: "dinner"},
            8: {stream_id: 9, topic: "dinner"},
        });
        expect(state.narrows["channel:9"]?.message_ids).toEqual([5, 6, 7]);
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([]);
        expect(state.narrows["topic:9:dinner"]?.message_ids).toEqual([4, 5, 6, 7]);
        expect(effects.stale_topic_channel_ids).toEqual(new Set());
    });

    it("moves later messages to another channel", () => {
        const state = moved_state();
        const effects = apply(state, {
            ...move,
            new_stream_id: 10,
            propagate_mode: "change_later",
            message_ids: [6, 7],
        });
        expect(state.messages[7]).toMatchObject({
            stream_id: 10,
            topic: "lunch",
            // Whether the user was subscribed to the old channel says
            // nothing about this one.
            is_historical: undefined,
        });
        expect(state.narrows["channel:9"]?.message_ids).toEqual([5]);
        expect(state.narrows["topic:10:lunch"]?.message_ids).toEqual([6, 7]);
        expect(state.topics[10]).toEqual([{topic: "lunch", max_message_id: 7}]);
        // The old topic's newest message moved, so its topics are stale.
        expect(effects.stale_topic_channel_ids).toEqual(new Set([9]));
    });

    it("moves one older message without touching the old topic", () => {
        const state = moved_state();
        const effects = apply(state, {
            ...move,
            subject: "tea",
            propagate_mode: "change_one",
            message_ids: [6],
        });
        expect(state.topics[9]).toEqual([
            {topic: "lunch", max_message_id: 7},
            {topic: "tea", max_message_id: 6},
            {topic: "dinner", max_message_id: 4},
        ]);
        expect(effects.stale_topic_channel_ids).toEqual(new Set());
    });

    it("changes the case of a topic in place", () => {
        const state = moved_state();
        apply(state, {
            ...move,
            subject: "Lunch",
            propagate_mode: "change_all",
            message_ids: [5, 6, 7],
        });
        expect(state.messages[5]).toMatchObject({topic: "Lunch"});
        expect(state.topics[9]?.[0]).toEqual({topic: "Lunch", max_message_id: 7});
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([5, 6, 7]);
    });

    it("changes the case of a topic it does not list", () => {
        const state = moved_state();
        apply(state, {
            ...move,
            stream_id: 10,
            subject: "Lunch",
            propagate_mode: "change_all",
            message_ids: [50],
        });
        expect(state.topics[10]).toEqual([]);
    });

    it("fetches again a loaded narrow that unloaded messages moved into", () => {
        const state = moved_state();
        const effects = apply(state, {
            ...move,
            new_stream_id: 10,
            propagate_mode: "change_all",
            message_ids: [3, 5, 6, 7],
        });
        // Message 3 was never loaded, and now belongs to topic:10:lunch,
        // which has loaded everything.
        expect(effects.stale_narrow_keys).toEqual(new Set(["topic:10:lunch"]));
        const loaded_only = moved_state();
        expect(
            apply(loaded_only, {
                ...move,
                new_stream_id: 10,
                propagate_mode: "change_all",
                message_ids: [5, 6, 7],
            }).stale_narrow_keys,
        ).toEqual(new Set());
    });

    it("ignores a move without its origin", () => {
        const state = moved_state();
        apply(state, {...move, orig_subject: undefined, subject: "tea", message_ids: [6]});
        expect(state.messages[6]).toMatchObject({topic: "lunch"});
    });
});

describe("moves of messages that are not loaded", () => {
    it("notes where they went", () => {
        const state = make_app_state({messages: {5: make_channel_message({id: 5})}});
        const move = (message_ids: number[]): void => {
            apply(state, {
                type: "update_message",
                message_id: message_ids[0]!,
                message_ids,
                flags: [],
                edit_timestamp: 1,
                rendering_only: false,
                stream_id: 9,
                orig_subject: "lunch",
                subject: "dinner",
                propagate_mode: "change_later",
            });
        };
        move([5]);
        expect(state.moves_of_unloaded_messages).toEqual([]);
        move([5, 6]);
        expect(state.moves_of_unloaded_messages).toEqual([
            {message_ids: [5, 6], channel_id: 9, topic: "dinner"},
        ]);
    });
});

describe("delete_message events", () => {
    it("removes messages from the state, narrows and unreads", () => {
        const state = make_app_state({
            messages: {
                5: make_channel_message({id: 5}),
                6: make_channel_message({id: 6}),
            },
            narrows: {"channel:9": loaded([5, 6])},
            topics: {9: [{topic: "lunch", max_message_id: 6}], 10: []},
            unread_message_ids: {6: true},
            unread_channel_messages: {6: {stream_id: 9, topic: "lunch"}},
        });
        const effects = apply(state, {
            type: "delete_message",
            message_type: "stream",
            message_ids: [6],
            stream_id: 9,
            topic: "lunch",
        });
        expect(Object.keys(state.messages)).toEqual(["5"]);
        expect(state.topics_of_deleted_messages).toEqual({6: {channel_id: 9, topic: "lunch"}});
        expect(state.narrows["channel:9"]?.message_ids).toEqual([5]);
        expect(state.unread_message_ids).toEqual({});
        expect(state.unread_channel_messages).toEqual({});
        expect(effects.stale_topic_channel_ids).toEqual(new Set([9]));
    });

    it("forgets a conversation whose known messages are deleted", () => {
        const state = make_app_state({
            messages: {
                4: make_direct_message({id: 4}),
                5: make_direct_message({id: 5}),
            },
            recent_dm_conversations: {"8": 5, "12": 3},
        });
        const remove = (message_id: number): Set<string> =>
            apply(state, {
                type: "delete_message",
                message_type: "private",
                message_ids: [message_id],
            }).emptied_dm_conversations;
        expect(remove(5)).toEqual(new Set());
        expect(state.recent_dm_conversations).toEqual({"8": 5, "12": 3});
        expect(remove(4)).toEqual(new Set(["8"]));
        expect(state.recent_dm_conversations).toEqual({"12": 3});
        // A message that is not loaded says nothing about its conversation.
        expect(remove(3)).toEqual(new Set());
    });

    it("deletes direct messages", () => {
        const state = make_app_state({
            messages: {4: make_direct_message({id: 4})},
            narrows: {"dm:8": loaded([4])},
        });
        const effects = apply(state, {
            type: "delete_message",
            message_type: "private",
            message_ids: [4],
        });
        expect(state.messages).toEqual({});
        expect(state.narrows["dm:8"]?.message_ids).toEqual([]);
        expect(effects.stale_topic_channel_ids).toEqual(new Set());
    });
});

describe("reaction events", () => {
    const tada = {emoji_name: "tada", emoji_code: "1f389", reaction_type: "unicode_emoji"};

    it("adds and removes a user's reaction once", () => {
        const state = make_app_state({messages: {5: make_channel_message({id: 5})}});
        apply(
            state,
            {type: "reaction", op: "add", message_id: 5, user_id: 8, ...tada},
            {type: "reaction", op: "add", message_id: 5, user_id: 8, ...tada},
            {type: "reaction", op: "add", message_id: 5, user_id: 11, ...tada},
        );
        expect(state.messages[5]?.reactions).toEqual([
            {...tada, user_id: 8},
            {...tada, user_id: 11},
        ]);
        apply(
            state,
            {type: "reaction", op: "remove", message_id: 5, user_id: 8, ...tada},
            {type: "reaction", op: "remove", message_id: 5, user_id: 8, ...tada},
            {type: "reaction", op: "add", message_id: 99, user_id: 8, ...tada},
        );
        expect(state.messages[5]?.reactions).toEqual([{...tada, user_id: 11}]);
    });

    it("updates the reactions view", () => {
        const state = make_app_state({
            messages: {5: make_channel_message({id: 5, sender_id: 11})},
            narrows: {my_reactions: loaded([], true, true)},
        });
        apply(state, {type: "reaction", op: "add", message_id: 5, user_id: 8, ...tada});
        expect(state.narrows["my_reactions"]?.message_ids).toEqual([5]);
        apply(state, {type: "reaction", op: "remove", message_id: 5, user_id: 8, ...tada});
        expect(state.narrows["my_reactions"]?.message_ids).toEqual([]);
    });
});

describe("submessage events", () => {
    const vote = {msg_type: "widget", content: '{"type":"vote","key":"8,1","vote":1}'};

    it("keeps a new message's submessages in id order", () => {
        const state = make_app_state();
        const widget = {message_id: 5, sender_id: 8, msg_type: "widget"};
        apply(
            state,
            message_event(
                server_stream_message({
                    id: 5,
                    submessages: [
                        {id: 2, content: '{"type":"vote","key":"canned,0","vote":1}', ...widget},
                        {id: 1, content: '{"widget_type":"poll","extra_data":null}', ...widget},
                    ],
                }),
            ),
        );
        expect(state.messages[5]?.submessages.map(({id}) => id)).toEqual([1, 2]);
    });

    it("gives a sent message's echo the widget from its message event", () => {
        // As the web app's echo.process_from_server: the send response
        // left the echo under its server id, with no submessages.
        const state = make_app_state({messages: {5: make_channel_message({id: 5, sender_id: 8})}});
        const setup = {
            id: 1,
            message_id: 5,
            sender_id: 8,
            msg_type: "widget",
            content: '{"widget_type":"poll","extra_data":null}',
        };
        apply(
            state,
            message_event(
                server_stream_message({id: 5, sender_id: 8, submessages: [setup]}),
                ["read"],
                "4.01",
            ),
        );
        expect(state.messages[5]?.submessages).toEqual([setup]);
    });

    it("adds each submessage once, in id order", () => {
        const state = make_app_state({messages: {5: make_channel_message({id: 5})}});
        apply(
            state,
            {type: "submessage", submessage_id: 3, message_id: 5, sender_id: 8, ...vote},
            {type: "submessage", submessage_id: 1, message_id: 5, sender_id: 11, ...vote},
            {type: "submessage", submessage_id: 3, message_id: 5, sender_id: 8, ...vote},
            {type: "submessage", submessage_id: 2, message_id: 99, sender_id: 8, ...vote},
        );
        expect(state.messages[5]?.submessages).toEqual([
            {id: 1, message_id: 5, sender_id: 11, ...vote},
            {id: 3, message_id: 5, sender_id: 8, ...vote},
        ]);
    });
});

describe("update_message_flags events", () => {
    it("counts a loaded message's wildcard mention only outside muted topics", () => {
        const state = make_app_state({
            channels: {10: make_channel({stream_id: 10, name: "Verona", is_muted: true})},
            messages: {
                5: make_channel_message({
                    id: 5,
                    stream_id: 10,
                    topic: "plays",
                    is_read: true,
                    is_mentioned: true,
                    is_stream_wildcard_mentioned: true,
                }),
                6: make_channel_message({
                    id: 6,
                    stream_id: 10,
                    topic: "plays",
                    is_read: true,
                    is_mentioned: true,
                }),
            },
        });
        apply(state, {
            type: "update_message_flags",
            op: "remove",
            flag: "read",
            messages: [5, 6],
            message_details: {
                "5": {type: "stream", stream_id: 10, topic: "plays", mentioned: true},
                "6": {type: "stream", stream_id: 10, topic: "plays", mentioned: true},
            },
            all: false,
        });
        expect(state.unread_message_ids).toEqual({5: true, 6: true});
        expect(state.unread_mention_ids).toEqual({6: true});
    });

    function unread_state(): AppState {
        return make_app_state({
            messages: {
                5: make_channel_message({id: 5, is_read: false}),
                6: make_direct_message({id: 6, is_read: false}),
                7: make_channel_message({id: 7, topic: "tea"}),
            },
            unread_message_ids: {5: true, 6: true, 30: true},
            unread_channel_messages: {
                5: {stream_id: 9, topic: "lunch"},
                30: {stream_id: 9, topic: "x"},
            },
            unread_direct_messages: {6: "8"},
        });
    }

    it("counts unread mentions until they are read", () => {
        const state = unread_state();
        apply(
            state,
            message_event(server_stream_message({id: 40}), ["mentioned"]),
            message_event(server_stream_message({id: 41}), ["read", "mentioned"]),
            message_event(server_stream_message({id: 42}), ["stream_wildcard_mentioned"]),
        );
        expect(state.unread_mention_ids).toEqual({40: true, 42: true});
        expect(state.unread_mention_count).toBe(2);
        apply(state, {
            type: "update_message_flags",
            op: "add",
            flag: "read",
            messages: [40],
            all: false,
        });
        expect(state.unread_mention_ids).toEqual({42: true});
        // Marking a message as unread again counts its mention, as the
        // event's details tell, or else the loaded message.
        apply(state, {
            type: "update_message_flags",
            op: "remove",
            flag: "read",
            messages: [40, 7],
            all: false,
            message_details: {
                "40": {type: "stream", stream_id: 9, topic: "lunch", mentioned: true},
                "7": {type: "stream", stream_id: 9, topic: "tea"},
            },
        });
        expect(state.unread_mention_ids).toEqual({40: true, 42: true});
        // An edit can remove a mention.
        apply(state, {
            type: "update_message",
            user_id: 8,
            edit_timestamp: 1_764_600_000,
            message_id: 42,
            message_ids: [42],
            flags: [],
            rendering_only: false,
            rendered_content: "<p>edited</p>",
            content: "edited",
        });
        expect(state.unread_mention_ids).toEqual({40: true});
        expect(state.unread_mention_count).toBe(1);
        apply(state, {
            type: "update_message_flags",
            op: "add",
            flag: "read",
            messages: [],
            all: true,
        });
        expect(state.unread_mention_ids).toEqual({});
        expect(state.unread_mention_count).toBe(0);
    });

    it("marks messages as read", () => {
        const state = unread_state();
        apply(state, {
            type: "update_message_flags",
            op: "add",
            flag: "read",
            messages: [5, 6],
            all: false,
        });
        expect(state.unread_message_ids).toEqual({30: true});
        expect(state.unread_channel_messages).toEqual({30: {stream_id: 9, topic: "x"}});
        expect(state.unread_direct_messages).toEqual({});
        expect(state.unread_direct_message_counts).toEqual({});
        expect(state.messages[5]?.is_read).toBe(true);
        expect(state.messages[6]?.is_read).toBe(true);
    });

    it("marks all messages as read", () => {
        const state = unread_state();
        apply(state, {
            type: "update_message_flags",
            op: "add",
            flag: "read",
            messages: [],
            all: true,
        });
        expect(state.unread_message_ids).toEqual({});
        expect(state.unread_channel_messages).toEqual({});
        expect(state.unread_direct_messages).toEqual({});
        expect(state.unread_direct_message_counts).toEqual({});
        expect(state.unread_direct_message_count).toBe(0);
        expect(Object.values(state.messages).every((message) => message.is_read)).toBe(true);
    });

    it("marks messages as unread from the event's details or the loaded message", () => {
        const state = make_app_state({
            messages: {
                7: make_channel_message({id: 7, topic: "tea"}),
                8: make_direct_message({id: 8}),
            },
        });
        apply(state, {
            type: "update_message_flags",
            op: "remove",
            flag: "read",
            messages: [7, 8, 31, 32, 33, 34],
            message_details: {
                "31": {type: "stream", stream_id: 9, topic: "dinner", unmuted_stream_msg: true},
                "32": {type: "private", user_ids: [8]},
                // A message the current user sent to themselves.
                "34": {type: "private", user_ids: []},
            },
            all: false,
        });
        expect(state.unread_message_ids).toEqual({
            7: true,
            8: true,
            31: true,
            32: true,
            34: true,
        });
        expect(state.unread_direct_messages).toEqual({8: "8", 32: "8", 34: "11"});
        expect(state.unread_direct_message_counts).toEqual({"8": 2, "11": 1});
        expect(state.unread_channel_messages).toEqual({
            7: {stream_id: 9, topic: "tea"},
            31: {stream_id: 9, topic: "dinner"},
        });
        expect(state.messages[7]?.is_read).toBe(false);
        expect(state.topics[9]).toEqual([
            {topic: "dinner", max_message_id: 31},
            {topic: "tea", max_message_id: 7},
            {topic: "lunch", max_message_id: 3},
        ]);
    });

    it("stars and unstars loaded messages and ignores other flags", () => {
        const state = unread_state();
        apply(
            state,
            {
                type: "update_message_flags",
                op: "add",
                flag: "starred",
                messages: [5, 99],
                all: false,
            },
            {
                type: "update_message_flags",
                op: "add",
                flag: "has_alert_word",
                messages: [6],
                all: false,
            },
        );
        expect(state.messages[5]?.is_starred).toBe(true);
        apply(state, {type: "update_message_flags", op: "remove", flag: "starred", messages: [5]});
        expect(state.messages[5]?.is_starred).toBe(false);
    });

    it("hides and shows loaded messages' link previews", () => {
        const state = unread_state();
        apply(state, {
            type: "update_message_flags",
            op: "add",
            flag: "hide_link_previews",
            messages: [5, 99],
            all: false,
        });
        expect(state.messages[5]?.hide_link_previews).toBe(true);
        expect(state.messages[6]?.hide_link_previews).toBe(false);
        apply(state, {
            type: "update_message_flags",
            op: "remove",
            flag: "hide_link_previews",
            messages: [5],
        });
        expect(state.messages[5]?.hide_link_previews).toBe(false);
    });

    it("collapses and uncollapses loaded messages", () => {
        const state = unread_state();
        apply(state, {
            type: "update_message_flags",
            op: "add",
            flag: "collapsed",
            messages: [5, 99],
            all: false,
        });
        expect(state.messages[5]?.is_collapsed).toBe(true);
        expect(state.messages[99]).toBeUndefined();
        apply(state, {
            type: "update_message_flags",
            op: "remove",
            flag: "collapsed",
            messages: [5, 99],
        });
        expect(state.messages[5]?.is_collapsed).toBe(false);
    });

    it("counts starred messages, loaded or not, until unstarred or deleted", () => {
        const state = unread_state();
        const star = (op: string, messages: number[]): void => {
            apply(state, {type: "update_message_flags", op, flag: "starred", messages, all: false});
        };
        star("add", [5, 99, 99]);
        expect(state.starred_message_ids).toEqual({5: true, 99: true});
        expect(state.starred_message_count).toBe(2);
        star("remove", [99, 98]);
        expect(state.starred_message_ids).toEqual({5: true});
        apply(state, {type: "delete_message", message_type: "stream", message_ids: [5]});
        expect(state.starred_message_ids).toEqual({});
        expect(state.starred_message_count).toBe(0);
    });

    it("updates the starred messages view", () => {
        const state = unread_state();
        state.narrows["starred"] = loaded([], true, true);
        apply(state, {
            type: "update_message_flags",
            op: "add",
            flag: "starred",
            messages: [5],
            all: false,
        });
        expect(state.narrows["starred"]?.message_ids).toEqual([5]);
        apply(state, {type: "update_message_flags", op: "remove", flag: "starred", messages: [5]});
        expect(state.narrows["starred"]?.message_ids).toEqual([]);
    });
});

describe("subscription and stream events", () => {
    it("adds and removes subscriptions", () => {
        const state = make_app_state({fetched_topics: {9: true, 11: true}});
        apply(state, {
            type: "subscription",
            op: "add",
            subscriptions: [server_subscription(11, "Scotland", "#e79ab5")],
        });
        expect(state.channels[11]).toMatchObject({
            stream_id: 11,
            name: "Scotland",
            color: "#e79ab5",
            is_newly_subscribed: true,
        });
        expect(state.topics[11]).toEqual([]);
        apply(state, {
            type: "subscription",
            op: "remove",
            subscriptions: [{name: "Denmark", stream_id: 9}],
        });
        expect(state.channels[9]).toBeUndefined();
        expect(state.topics[9]).toBeUndefined();
        // Both are fetched again when needed.
        expect(state.fetched_topics).toEqual({});
    });

    it("keeps fetched subscribers current", () => {
        const state = make_app_state({
            channel_subscribers: {
                9: {status: "loaded", subscribed: {8: true, 11: true}},
                10: {status: "loading", subscribed: {}},
            },
        });
        apply(
            state,
            {type: "subscription", op: "peer_add", stream_ids: [9, 10, 77], user_ids: [12]},
            {type: "subscription", op: "peer_remove", stream_ids: [9, 10], user_ids: [8]},
        );
        // While loading, a removal is kept, to win over the list.
        expect(state.channel_subscribers).toEqual({
            9: {status: "loaded", subscribed: {11: true, 12: true}},
            10: {status: "loading", subscribed: {8: false, 12: true}},
        });
        apply(
            state,
            {type: "subscription", op: "remove", subscriptions: [{name: "Denmark", stream_id: 9}]},
            {
                type: "subscription",
                op: "add",
                subscriptions: [server_subscription(10, "Verona", "#c2726a")],
            },
        );
        expect(state.channel_subscribers[9]?.subscribed).toEqual({12: true});
        expect(state.channel_subscribers[10]?.subscribed).toEqual({8: false, 11: true, 12: true});
        apply(state, {type: "stream", op: "delete", stream_ids: [10], streams: []});
        expect(state.channel_subscribers[10]).toBeUndefined();
    });

    it("forgets the messages of a channel the user may no longer see", () => {
        const state = make_app_state({
            messages: {
                3: make_channel_message({id: 3, stream_id: 9}),
                4: make_channel_message({id: 4, stream_id: 10}),
            },
            narrows: {
                combined_feed: loaded([3, 4]),
                "topic:9:lunch": loaded([3], false),
                "channel:10": loaded([4]),
            },
        });
        apply(state, message_event(server_stream_message({id: 5, stream_id: 9})));
        expect(state.unread_message_ids).toEqual({5: true});
        apply(
            state,
            {type: "subscription", op: "remove", subscriptions: [{name: "Denmark", stream_id: 9}]},
            {type: "stream", op: "delete", stream_ids: [9], streams: []},
        );
        expect(Object.keys(state.messages)).toEqual(["4"]);
        expect(state.unread_message_ids).toEqual({});
        expect(state.narrows).toEqual({
            combined_feed: loaded([4]),
            "topic:9:lunch": loaded([], true, true),
            "channel:10": loaded([4]),
        });
    });

    it("fetches the views of a channel subscribed again for what they missed", () => {
        const state = make_app_state({
            narrows: {
                "topic:9:lunch": loaded([3]),
                "channel:9": loaded([3]),
                "channel:10": loaded([]),
            },
        });
        const added = {
            type: "subscription",
            op: "add",
            subscriptions: [server_subscription(9, "Denmark", "#76ce90")],
        };
        // Already subscribed: nothing was missed.
        expect(apply(state, added).stale_narrow_keys).toEqual(new Set());
        apply(state, {
            type: "subscription",
            op: "remove",
            subscriptions: [{name: "Denmark", stream_id: 9}],
        });
        expect(apply(state, added).stale_narrow_keys).toEqual(
            new Set(["topic:9:lunch", "channel:9"]),
        );
    });

    it("keeps the topics of a channel subscribed again", () => {
        const state = make_app_state();
        apply(state, {
            type: "subscription",
            op: "add",
            subscriptions: [server_subscription(9, "Denmark", "#76ce90")],
        });
        expect(state.topics[9]).toEqual([{topic: "lunch", max_message_id: 3}]);
    });

    it("updates personal channel properties", () => {
        const state = make_app_state();
        const update = {type: "subscription", op: "update", stream_id: 9};
        apply(
            state,
            {...update, property: "color", value: "#a6c7e5"},
            {...update, property: "pin_to_top", value: true},
        );
        expect(state.channels[9]).toMatchObject({color: "#a6c7e5", pin_to_top: true});
        apply(state, {...update, property: "is_muted", value: true});
        expect(state.channels[9]?.is_muted).toBe(true);
        // Servers also send the legacy in_home_view, which is ignored.
        apply(state, {...update, property: "in_home_view", value: true});
        expect(state.channels[9]?.is_muted).toBe(true);
        apply(
            state,
            {...update, property: "desktop_notifications", value: true},
            {...update, property: "audible_notifications", value: false},
            {...update, property: "push_notifications", value: true},
            {...update, property: "email_notifications", value: true},
            {...update, property: "wildcard_mentions_notify", value: false},
        );
        expect(state.channels[9]).toMatchObject({
            desktop_notifications: true,
            audible_notifications: false,
            push_notifications: true,
            email_notifications: true,
            wildcard_mentions_notify: false,
        });
        // null follows the user setting again.
        apply(state, {...update, property: "desktop_notifications", value: null});
        expect(state.channels[9]?.desktop_notifications).toBeNull();
        const before = structuredClone(state.channels);
        apply(
            state,
            {...update, property: "color", value: 3},
            {...update, property: "audible_notifications", value: "yes"},
            {...update, property: "is_muted", value: null},
            {...update, property: "web_left_sidebar_topics_order", value: null},
            {...update, stream_id: 99, property: "color", value: "#a6c7e5"},
        );
        expect(state.channels).toEqual(before);
    });

    it("takes a muted channel out of the combined feed and fetches it again on unmute", () => {
        const state = make_app_state({
            messages: {
                5: make_channel_message({id: 5}),
                6: make_direct_message({id: 6}),
                7: make_channel_message({id: 7, stream_id: 10}),
            },
            narrows: {combined_feed: loaded([5, 6, 7]), "channel:9": loaded([5])},
        });
        const update = {type: "subscription", op: "update", stream_id: 9, property: "is_muted"};
        let effects = apply(state, {...update, value: true});
        expect(state.narrows["combined_feed"]?.message_ids).toEqual([6, 7]);
        expect(state.narrows["channel:9"]?.message_ids).toEqual([5]);
        expect(effects.stale_narrow_keys).toEqual(new Set());
        // Muting again changes nothing.
        effects = apply(state, {...update, value: true});
        expect(effects.stale_narrow_keys).toEqual(new Set());
        effects = apply(state, {...update, value: false});
        // Message 5 is before the loaded range now, so it waits for
        // the new fetch.
        expect(state.narrows["combined_feed"]?.message_ids).toEqual([6, 7]);
        expect(effects.stale_narrow_keys).toEqual(new Set(["combined_feed"]));
        Reflect.deleteProperty(state.narrows, "combined_feed");
        apply(state, {...update, value: true});
        effects = apply(state, {...update, value: false});
        expect(effects.stale_narrow_keys).toEqual(new Set());
    });

    it("looks for older messages once a channel's history becomes public", () => {
        const state = make_app_state();
        state.channels[9]!.history_public_to_subscribers = false;
        state.narrows = {
            "topic:9:lunch": loaded([4], true, true),
            "topic:9:empty": loaded([], true, true),
            // Opens where a link leads.
            "topic:9:dinner": {...loaded([], false), loading: true},
        };
        const update = {type: "stream", op: "update", stream_id: 9};
        const now_public = {...update, property: "history_public_to_subscribers", value: true};
        expect(apply(state, now_public).stale_narrow_keys).toEqual(new Set(["topic:9:empty"]));
        expect(state.narrows["topic:9:lunch"]!.found_oldest).toBe(false);
        expect(apply(state, now_public).stale_narrow_keys).toEqual(new Set());

        state.channels[9]!.history_public_to_subscribers = false;
        state.narrows["topic:9:lunch"]!.found_oldest = true;
        apply(state, {
            ...update,
            property: "invite_only",
            value: false,
            is_web_public: false,
            history_public_to_subscribers: true,
        });
        expect(state.narrows["topic:9:lunch"]!.found_oldest).toBe(false);
    });

    it("updates global channel properties", () => {
        const state = make_app_state();
        const update = {type: "stream", op: "update", stream_id: 9};
        apply(
            state,
            {...update, property: "name", value: "Danmark"},
            {
                ...update,
                property: "description",
                value: "Hamlet's home",
                rendered_description: "<p>Hamlet's home</p>",
            },
            {...update, property: "invite_only", value: true, is_web_public: false},
            {...update, property: "is_web_public", value: true},
            {...update, property: "topics_policy", value: "empty_topic_only"},
            {...update, property: "default_code_block_language", value: "rust"},
            {
                ...update,
                property: "invite_only",
                value: true,
                is_web_public: false,
                history_public_to_subscribers: false,
            },
            {...update, property: "message_retention_days", value: 30},
            {...update, property: "default_push_notifications", value: true},
        );
        expect(state.channels[9]).toMatchObject({
            name: "Danmark",
            description: "Hamlet's home",
            rendered_description: "<p>Hamlet's home</p>",
            invite_only: true,
            is_web_public: false,
            topics_policy: "empty_topic_only",
            default_code_block_language: "rust",
            history_public_to_subscribers: false,
            message_retention_days: 30,
            default_push_notifications: true,
        });
        apply(
            state,
            {...update, property: "history_public_to_subscribers", value: true},
            {...update, property: "message_retention_days", value: null},
        );
        expect(state.channels[9]).toMatchObject({
            history_public_to_subscribers: true,
            message_retention_days: null,
        });
        const before = structuredClone(state.channels);
        apply(
            state,
            {...update, property: "rendered_description", value: "<p>x</p>"},
            {...update, property: "is_announcement_only", value: false},
            {...update, property: "topics_policy", value: "weird"},
            {...update, property: "default_code_block_language", value: null},
            {...update, property: "stream_post_policy", value: 2},
            {...update, stream_id: 99, property: "name", value: "Nowhere"},
        );
        expect(state.channels).toEqual(before);
    });

    it("moves a channel between folders, and tracks its recent activity", () => {
        const state = make_app_state();
        const update = {type: "stream", op: "update", stream_id: 9};
        apply(
            state,
            {...update, property: "folder_id", value: 2},
            {...update, property: "is_recently_active", value: false},
        );
        expect(state.channels[9]).toMatchObject({folder_id: 2, is_recently_active: false});
        apply(state, {...update, property: "folder_id", value: null});
        expect(state.channels[9]?.folder_id).toBeNull();
    });

    it("keeps the channels the user left or can newly see", () => {
        const state = make_app_state({
            unsubscribed_channels: {11: make_channel_info({stream_id: 11, name: "Scotland"})},
        });
        apply(state, {
            type: "subscription",
            op: "remove",
            subscriptions: [{name: "Denmark", stream_id: 9}],
        });
        expect(state.unsubscribed_channels[9]).toEqual(
            make_channel_info({stream_id: 9, name: "Denmark", subscriber_count: 2}),
        );
        apply(state, {
            type: "subscription",
            op: "add",
            subscriptions: [server_subscription(11, "Scotland", "#e79ab5")],
        });
        expect(state.unsubscribed_channels[11]).toBeUndefined();
        expect(state.channels[11]).toMatchObject({name: "Scotland", subscriber_count: 10});

        const {color, is_muted, pin_to_top, ...created} = server_subscription(12, "Rome", "");
        apply(state, {type: "stream", op: "create", streams: [created]});
        expect(state.unsubscribed_channels[12]).toMatchObject({name: "Rome", subscriber_count: 10});
        // A channel the user is subscribed to stays so.
        apply(state, {type: "stream", op: "create", streams: [{...created, stream_id: 10}]});
        expect(state.unsubscribed_channels[10]).toBeUndefined();
        expect(state.channels[10]?.name).toBe("Verona");

        apply(state, {type: "stream", op: "delete", streams: [], stream_ids: [9, 12]});
        expect(Object.keys(state.unsubscribed_channels)).toEqual([]);
    });

    it("counts subscribers from the list sent with a subscription", () => {
        const state = make_app_state();
        apply(state, {
            type: "subscription",
            op: "add",
            subscriptions: [
                {...server_subscription(11, "Scotland", "#e79ab5"), subscribers: [8, 11]},
            ],
        });
        expect(state.channels[11]?.subscriber_count).toBe(2);
    });

    it("replaces a channel's subscribers with those sent with a subscription", () => {
        const subscribed = {22: true, 14: false};
        const state = make_app_state({
            channel_subscribers: {
                11: {status: "loaded", subscribed: {11: true}},
                12: {status: "failed", subscribed: {}},
                13: {status: "loading", subscribed},
            },
        });
        const subscribers = [state.current_user_id, 20, 21];
        apply(state, {
            type: "subscription",
            op: "add",
            subscriptions: [11, 12, 13, 14].map((stream_id) => ({
                ...server_subscription(stream_id, `channel ${stream_id}`, "#e79ab5"),
                subscribers,
            })),
        });
        const all = Object.fromEntries(subscribers.map((user_id) => [user_id, true]));
        expect(state.channel_subscribers[11]).toEqual({status: "loaded", subscribed: all});
        expect(state.channel_subscribers[12]).toEqual({status: "loaded", subscribed: all});
        // The list on its way may have those who left.
        expect(state.channel_subscribers[13]).toEqual({
            status: "loading",
            subscribed: {...all, 22: false, 14: false},
        });
        // The client asks for a list once it needs one.
        expect(state.channel_subscribers[14]).toBeUndefined();

        // Without the list, only the user is known to have joined.
        apply(state, {
            type: "subscription",
            op: "add",
            subscriptions: [server_subscription(11, "Scotland", "#e79ab5")],
        });
        expect(state.channel_subscribers[11]?.subscribed).toEqual(all);
    });

    it("keeps subscriber counts current", () => {
        const state = make_app_state({
            channels: {
                9: make_channel({stream_id: 9, subscriber_count: 2}),
                10: make_channel({stream_id: 10, subscriber_count: 5}),
            },
            unsubscribed_channels: {
                11: make_channel_info({stream_id: 11, subscriber_count: 0}),
                12: make_channel_info({stream_id: 12, subscriber_count: undefined}),
            },
            channel_subscribers: {9: {status: "loaded", subscribed: {8: true, 11: true}}},
        });
        const peer = (
            op: string,
            stream_ids: number[],
            user_ids: number[],
        ): Record<string, unknown> => ({
            type: "subscription",
            op,
            stream_ids,
            user_ids,
        });
        apply(
            state,
            // User 8 is already a loaded subscriber of channel 9.
            peer("peer_add", [9, 10, 11, 12, 99], [8, 12]),
            peer("peer_remove", [9, 10], [12, 20]),
        );
        // Channel 9's loaded list knows that user 20 was not a
        // subscriber; channel 10 has no list, so each removal counts.
        expect(state.channels[9]?.subscriber_count).toBe(2);
        expect(state.channels[10]?.subscriber_count).toBe(5);
        expect(state.unsubscribed_channels[11]?.subscriber_count).toBe(2);
        expect(state.unsubscribed_channels[12]?.subscriber_count).toBeUndefined();
        // A count never goes below zero.
        apply(state, peer("peer_remove", [11], [8, 12, 20]));
        expect(state.unsubscribed_channels[11]?.subscriber_count).toBe(0);
    });

    it("updates channels the user is not subscribed to", () => {
        const state = make_app_state({
            unsubscribed_channels: {11: make_channel_info({stream_id: 11})},
        });
        const update = {type: "stream", op: "update", stream_id: 11};
        apply(
            state,
            {...update, property: "name", value: "Scotland"},
            {...update, property: "invite_only", value: true, is_web_public: false},
            {
                ...update,
                property: "can_subscribe_group",
                value: {direct_members: [11], direct_subgroups: []},
            },
            {...update, property: "can_add_subscribers_group", value: 14},
            {...update, property: "can_remove_subscribers_group", value: 14},
        );
        expect(state.unsubscribed_channels[11]).toEqual(
            make_channel_info({
                stream_id: 11,
                name: "Scotland",
                invite_only: true,
                can_subscribe_group: {direct_members: [11], direct_subgroups: []},
                can_add_subscribers_group: 14,
                can_remove_subscribers_group: 14,
            }),
        );
    });

    it("updates who may administer a channel and move and delete its messages", () => {
        const state = make_app_state();
        const update = {type: "stream", op: "update", stream_id: 9};
        const group = {direct_members: [8], direct_subgroups: [12]};
        apply(
            state,
            {...update, property: "can_administer_channel_group", value: 11},
            {...update, property: "can_move_messages_out_of_channel_group", value: group},
            {...update, property: "can_move_messages_within_channel_group", value: 14},
            {...update, property: "can_delete_any_message_group", value: 12},
            {...update, property: "can_delete_own_message_group", value: 15},
            {...update, property: "can_send_message_group", value: 15},
            {...update, property: "can_resolve_topics_group", value: 13},
            {...update, property: "can_create_topic_group", value: group},
        );
        expect(state.channels[9]).toMatchObject({
            can_administer_channel_group: 11,
            can_move_messages_out_of_channel_group: group,
            can_move_messages_within_channel_group: 14,
            can_delete_any_message_group: 12,
            can_delete_own_message_group: 15,
            can_send_message_group: 15,
            can_resolve_topics_group: 13,
            can_create_topic_group: group,
        });
        apply(state, {...update, property: "can_administer_channel_group", value: "x"});
        expect(state.channels[9]?.can_administer_channel_group).toBe(11);
    });

    it("removes deleted channels", () => {
        const state = make_app_state({
            archived_channels: {12: make_channel_info({stream_id: 12, is_archived: true})},
        });
        apply(
            state,
            {type: "stream", op: "delete", streams: [{stream_id: 10}], stream_ids: [10]},
            {type: "stream", op: "delete", streams: [], stream_ids: [12]},
        );
        expect(Object.keys(state.channels)).toEqual(["9"]);
        expect(Object.keys(state.topics)).toEqual(["9"]);
        expect(state.archived_channels).toEqual({});
    });

    it("moves archived channels apart, and back when unarchived", () => {
        const state = make_app_state({
            unsubscribed_channels: {11: make_channel_info({stream_id: 11, name: "Scotland"})},
        });
        const archive = (stream_id: number, value: unknown): Record<string, unknown> => ({
            type: "stream",
            op: "update",
            stream_id,
            property: "is_archived",
            value,
        });
        apply(state, archive(9, true), archive(11, true), archive(99, true));
        expect(Object.keys(state.channels)).toEqual(["10"]);
        expect(state.topics[9]).toBeUndefined();
        expect(state.unsubscribed_channels).toEqual({});
        expect(state.archived_channels[9]).toMatchObject({name: "Denmark", is_archived: true});
        expect(state.archived_channels[11]).toMatchObject({name: "Scotland", is_archived: true});

        // Archived channels still get renamed, and their subscribers
        // counted.
        apply(
            state,
            {type: "stream", op: "update", stream_id: 9, property: "name", value: "Danmark"},
            {type: "subscription", op: "peer_add", stream_ids: [11], user_ids: [8]},
            {
                type: "subscription",
                op: "update",
                stream_id: 9,
                property: "pin_to_top",
                value: true,
            },
        );
        expect(state.archived_channels[9]).toMatchObject({name: "Danmark", pin_to_top: true});
        expect(state.archived_channels[11]?.subscriber_count).toBe(4);

        // Leaving an archived channel keeps it, without the user's
        // settings for it.
        apply(state, {type: "subscription", op: "remove", subscriptions: [{stream_id: 9}]});
        expect(state.archived_channels[9]).not.toHaveProperty("color");
        apply(state, {
            type: "subscription",
            op: "add",
            subscriptions: [{...server_subscription(9, "Danmark", "#a6c7e5"), is_archived: true}],
        });
        expect(state.archived_channels[9]).toMatchObject({color: "#a6c7e5"});
        expect(state.channels[9]).toBeUndefined();

        apply(state, archive(9, false), archive(11, false), archive(99, false), archive(10, "x"));
        expect(state.archived_channels).toEqual({});
        expect(state.channels[9]).toMatchObject({name: "Danmark", is_archived: false});
        expect(state.topics[9]).toEqual([]);
        expect(state.unsubscribed_channels[11]).toMatchObject({is_archived: false});
        expect(state.channels[10]?.is_archived).toBe(false);

        const {color, is_muted, pin_to_top, ...created} = server_subscription(12, "Rome", "");
        apply(state, {type: "stream", op: "create", streams: [{...created, is_archived: true}]});
        expect(state.archived_channels[12]).toMatchObject({name: "Rome"});
        expect(state.unsubscribed_channels[12]).toBeUndefined();
    });
});

describe("channel_folder events", () => {
    const folder = {
        description: "",
        rendered_description: "",
        creator_id: 11,
        date_created: 1_764_000_000,
        is_archived: false,
    };

    it("adds, renames, archives and reorders folders", () => {
        const state = make_app_state();
        apply(
            state,
            {
                type: "channel_folder",
                op: "add",
                channel_folder: {...folder, id: 1, name: "A", order: 0},
            },
            {
                type: "channel_folder",
                op: "add",
                channel_folder: {...folder, id: 2, name: "B", order: 1},
            },
            {type: "channel_folder", op: "update", channel_folder_id: 1, data: {name: "Front"}},
            {type: "channel_folder", op: "update", channel_folder_id: 2, data: {is_archived: true}},
            {type: "channel_folder", op: "update", channel_folder_id: 9, data: {name: "None"}},
            {type: "channel_folder", op: "reorder", order: [2, 1, 9]},
        );
        expect(state.channel_folders).toEqual({
            1: make_channel_folder({id: 1, name: "Front", order: 1}),
            2: make_channel_folder({id: 2, name: "B", order: 0, is_archived: true}),
        });
    });
});

describe("realm_user events", () => {
    it("adds, updates and removes users", () => {
        const state = make_app_state({
            messages: {
                5: make_channel_message({id: 5, sender_id: 8}),
                6: make_channel_message({id: 6, sender_id: 12}),
            },
        });
        apply(state, {
            type: "realm_user",
            op: "add",
            person: server_user(38, "Foo", "foo@zulip.com"),
        });
        expect(state.users[38]).toEqual({
            user_id: 38,
            full_name: "Foo",
            email: "foo@zulip.com",
            avatar_url: "/avatar/38",
            avatar_version: 1,
            is_bot: false,
            is_active: true,
            is_guest: false,
            role: 400,
            delivery_email: null,
            timezone: "",
            profile_data: {},
            date_joined: "2026-01-01T00:00:00+00:00",
            bot_type: null,
            bot_owner_id: null,
            is_system_bot: false,
            is_imported_stub: false,
            is_deleted: false,
        });
        apply(
            state,
            {type: "realm_user", op: "update", person: {user_id: 8, full_name: "Prince Hamlet"}},
            {type: "realm_user", op: "update", person: {user_id: 8, new_email: "prince@zulip.com"}},
            {
                type: "realm_user",
                op: "update",
                person: {user_id: 8, avatar_url: "/avatar/8?v=2", avatar_version: 2},
            },
            {type: "realm_user", op: "update", person: {user_id: 8, is_active: false}},
            {type: "realm_user", op: "update", person: {user_id: 8, role: 600}},
            {
                type: "realm_user",
                op: "update",
                person: {user_id: 8, delivery_email: "hamlet@example.com"},
            },
            {type: "realm_user", op: "update", person: {user_id: 8, bot_owner_id: 11}},
            {type: "realm_user", op: "update", person: {user_id: 99, full_name: "Nobody"}},
        );
        expect(state.users[8]).toMatchObject({
            full_name: "Prince Hamlet",
            email: "prince@zulip.com",
            avatar_url: "/avatar/8?v=2",
            avatar_version: 2,
            is_active: false,
            is_guest: true,
            role: 600,
            delivery_email: "hamlet@example.com",
            bot_owner_id: 11,
        });
        apply(
            state,
            {type: "realm_user", op: "update", person: {user_id: 8, role: 400}},
            {type: "realm_user", op: "update", person: {user_id: 8, delivery_email: null}},
        );
        expect(state.users[8]).toMatchObject({
            is_guest: false,
            role: 400,
            delivery_email: null,
        });
        expect(state.messages[5]).toMatchObject({
            sender_full_name: "Prince Hamlet",
            avatar_url: "/avatar/8?v=2",
        });
        // Messages keep the email they were sent with, as on the server.
        expect(state.messages[5]?.sender_email).not.toBe("prince@zulip.com");
        expect(state.messages[6]?.sender_full_name).toBe("King Hamlet");
        expect(state.users[99]).toBeUndefined();
        apply(state, {type: "realm_user", op: "remove", person: {user_id: 38, full_name: "Foo"}});
        expect(state.users[38]).toBeUndefined();
    });

    it("notes when the owner of an imported account claims it", () => {
        const state = make_app_state();
        state.users[8]!.is_imported_stub = true;
        apply(state, {
            type: "realm_user",
            op: "update",
            person: {user_id: 8, is_imported_stub: false},
        });
        expect(state.users[8]?.is_imported_stub).toBe(false);
    });

    it("updates time zones and custom profile field values", () => {
        const state = make_app_state();
        const update = {type: "realm_user", op: "update"};
        apply(
            state,
            {...update, person: {user_id: 8, timezone: "Asia/Kolkata"}},
            {
                ...update,
                person: {
                    user_id: 8,
                    custom_profile_field: {id: 3, value: "vim", rendered_value: "<p>vim</p>"},
                },
            },
            {...update, person: {user_id: 8, custom_profile_field: {id: 4, value: "x"}}},
            {...update, person: {user_id: 8, bot_owner_id: 11}},
        );
        expect(state.users[8]).toMatchObject({
            timezone: "Asia/Kolkata",
            bot_owner_id: 11,
            profile_data: {
                3: {value: "vim", rendered_value: "<p>vim</p>"},
                4: {value: "x", rendered_value: null},
            },
        });
        apply(state, {...update, person: {user_id: 8, custom_profile_field: {id: 4, value: null}}});
        expect(state.users[8]?.profile_data).toEqual({
            3: {value: "vim", rendered_value: "<p>vim</p>"},
        });
    });
});

describe("custom_profile_fields events", () => {
    it("replaces the fields, in their order", () => {
        const state = make_app_state();
        const field = (id: number, order: number): Record<string, unknown> => ({
            id,
            type: 1,
            order,
            name: `Field ${id}`,
            hint: "",
            field_data: "",
            display_in_profile_summary: true,
        });
        apply(state, {type: "custom_profile_fields", fields: [field(5, 2), field(6, 1)]});
        expect(state.custom_profile_fields.map(({id}) => id)).toEqual([6, 5]);
    });
});

describe("user_settings events", () => {
    it("updates the settings the client uses", () => {
        const state = make_app_state();
        const update = {type: "user_settings", op: "update"};
        apply(
            state,
            {...update, property: "enter_sends", value: true},
            {...update, property: "twenty_four_hour_time", value: true},
            {...update, property: "presence_enabled", value: false},
            {...update, property: "fluid_layout_width", value: true},
            {...update, property: "send_private_typing_notifications", value: false},
            {...update, property: "send_stream_typing_notifications", value: false},
            {...update, property: "emojiset", value: "text"},
            {...update, property: "starred_message_counts", value: false},
            {...update, property: "web_home_view", value: "recent_topics"},
            {...update, property: "demote_inactive_streams", value: 3},
            {...update, property: "web_left_sidebar_show_channel_folders", value: false},
            {...update, property: "web_left_sidebar_unreads_count_summary", value: false},
            {...update, property: "translate_emoticons", value: true},
            {...update, property: "web_right_click_opens_message_actions_menu", value: true},
            {...update, property: "display_emoji_reaction_users", value: false},
            {...update, property: "web_escape_navigates_to_home_view", value: false},
            {...update, property: "enable_desktop_notifications", value: false},
            {...update, property: "enable_sounds", value: false},
            {...update, property: "enable_stream_desktop_notifications", value: true},
            {...update, property: "enable_stream_audible_notifications", value: true},
            {...update, property: "enable_stream_push_notifications", value: true},
            {...update, property: "enable_stream_email_notifications", value: true},
            {...update, property: "wildcard_mentions_notify", value: false},
            {...update, property: "enable_followed_topic_desktop_notifications", value: false},
            {...update, property: "enable_followed_topic_audible_notifications", value: false},
            {
                ...update,
                property: "enable_followed_topic_wildcard_mentions_notify",
                value: false,
            },
            {...update, property: "pm_content_in_desktop_notifications", value: false},
            {...update, property: "notification_sound", value: "chime"},
            {...update, property: "enable_drafts_synchronization", value: false},
            {...update, property: "web_mark_read_on_scroll_policy", value: 3},
            {...update, property: "web_stream_unreads_count_display_policy", value: 1},
            {...update, property: "desktop_icon_count_display", value: 2},
            {...update, property: "user_list_style", value: 2},
            {...update, property: "web_channel_default_view", value: 2},
            {...update, property: "web_navigate_to_sent_message", value: false},
            {...update, property: "default_language", value: "de", language_name: "Deutsch"},
        );
        const updated = {
            enter_sends: true,
            twenty_four_hour_time: true,
            presence_enabled: false,
            fluid_layout_width: true,
            send_private_typing_notifications: false,
            send_stream_typing_notifications: false,
            receives_typing_notifications: true,
            emojiset: "text",
            starred_message_counts: false,
            web_home_view: "recent_topics",
            demote_inactive_streams: "never",
            web_left_sidebar_show_channel_folders: false,
            web_left_sidebar_unreads_count_summary: false,
            translate_emoticons: true,
            web_right_click_opens_message_actions_menu: true,
            display_emoji_reaction_users: false,
            web_escape_navigates_to_home_view: false,
            enable_desktop_notifications: false,
            enable_sounds: false,
            enable_stream_desktop_notifications: true,
            enable_stream_audible_notifications: true,
            enable_stream_push_notifications: true,
            enable_stream_email_notifications: true,
            wildcard_mentions_notify: false,
            enable_followed_topic_desktop_notifications: false,
            enable_followed_topic_audible_notifications: false,
            enable_followed_topic_wildcard_mentions_notify: false,
            pm_content_in_desktop_notifications: false,
            notification_sound: "chime",
            enable_drafts_synchronization: false,
            web_mark_read_on_scroll_policy: "never",
            web_stream_unreads_count_display_policy: "all_channels",
            desktop_icon_count_display: "dm_mention_followed_topic",
            user_list_style: "with_status",
            web_channel_default_view: "channel_feed",
            web_navigate_to_sent_message: false,
            default_language: "de",
        };
        expect(state.user_settings).toEqual(updated);
        apply(
            state,
            {...update, property: "enter_sends", value: "yes"},
            {...update, property: "emojiset", value: 1},
            {...update, property: "web_home_view", value: 1},
            {...update, property: "demote_inactive_streams", value: "never"},
            {...update, property: "notification_sound", value: null},
            {...update, property: "web_stream_unreads_count_display_policy", value: "1"},
            {...update, property: "enter_sends", value: 1},
            {...update, property: "user_list_style", value: "compact"},
            {...update, property: "web_channel_default_view", value: "2"},
            {...update, property: "left_side_userlist", value: false},
            {...update, property: "default_language", value: 1},
        );
        expect(state.user_settings).toEqual(updated);
    });
});

describe("typing events", () => {
    const hamlet = {user_id: 8, email: "hamlet@zulip.com"};
    const iago = {user_id: 11, email: "iago@zulip.com"};
    const othello = {user_id: 12, email: "othello@zulip.com"};
    const topic_typing = {type: "typing", message_type: "stream", stream_id: 9, topic: "Lunch"};
    const direct_typing = {
        type: "typing",
        message_type: "direct",
        recipients: [iago, othello, hamlet],
    };

    it("tracks the typists of each topic and conversation, sorted", () => {
        const state = make_app_state();
        apply(
            state,
            {...topic_typing, op: "start", sender: othello},
            {...topic_typing, topic: "lunch", op: "start", sender: hamlet},
            // A repeated start.
            {...topic_typing, op: "start", sender: hamlet},
            {...direct_typing, op: "start", sender: hamlet},
            {...direct_typing, recipients: [iago, othello], op: "start", sender: othello},
        );
        expect(state.typing_user_ids).toEqual({
            "topic:9:lunch": [8, 12],
            "dm:8,12": [8],
            "dm:12": [12],
        });
        apply(
            state,
            {...topic_typing, op: "stop", sender: othello},
            {...direct_typing, op: "stop", sender: hamlet},
            // Not typing there.
            {...direct_typing, recipients: [iago, othello], op: "stop", sender: hamlet},
            {...topic_typing, stream_id: 10, op: "stop", sender: hamlet},
        );
        expect(state.typing_user_ids).toEqual({"topic:9:lunch": [8], "dm:12": [12]});
    });

    it("ignores the current user's own typing", () => {
        const state = make_app_state();
        apply(
            state,
            {...topic_typing, op: "start", sender: iago},
            {...direct_typing, op: "start", sender: iago},
        );
        expect(state.typing_user_ids).toEqual({});
    });

    it("forgets the typists when the user turns off typing notifications", () => {
        const state = make_app_state();
        const setting = {type: "user_settings", op: "update"};
        apply(
            state,
            {...topic_typing, op: "start", sender: othello},
            {...setting, property: "receives_typing_notifications", value: true},
        );
        expect(state.typing_user_ids).toEqual({"topic:9:lunch": [12]});
        apply(state, {...setting, property: "receives_typing_notifications", value: false});
        expect(state.user_settings.receives_typing_notifications).toBe(false);
        expect(state.typing_user_ids).toEqual({});
    });

    it("tracks who is editing each message, but not the current user", () => {
        const state = make_app_state();
        const edit_typing = {
            type: "typing_edit_message",
            message_id: 31,
            recipient: {type: "channel", channel_id: 9, topic: "lunch"},
        };
        apply(
            state,
            {...edit_typing, op: "start", sender_id: 12},
            {...edit_typing, message_id: 32, op: "start", sender_id: 8},
            {...edit_typing, message_id: 33, op: "start", sender_id: 11},
        );
        expect(state.typing_user_ids).toEqual({"edit:31": [12], "edit:32": [8]});
        expect(is_message_editing(state, 31)).toBe(true);
        expect(is_message_editing(state, 33)).toBe(false);
        apply(state, {...edit_typing, op: "stop", sender_id: 12});
        expect(state.typing_user_ids).toEqual({"edit:32": [8]});
        expect(is_message_editing(state, 31)).toBe(false);
    });
});

describe("user_topic events", () => {
    it("sets and clears a topic's visibility policy", () => {
        const state = make_app_state();
        const event = {type: "user_topic", stream_id: 9, last_updated: 1_764_000_000};
        apply(
            state,
            {...event, topic_name: "Lunch", visibility_policy: 1},
            {...event, topic_name: "dinner", visibility_policy: 3},
            {...event, topic_name: "lunch", visibility_policy: 2},
        );
        expect(state.user_topics).toEqual(
            make_user_topics({9: {lunch: "unmuted", dinner: "followed"}}),
        );
        apply(
            state,
            {...event, topic_name: "LUNCH", visibility_policy: 0},
            // Already without a policy.
            {...event, topic_name: "tea", visibility_policy: 0},
            {...event, stream_id: 10, topic_name: "plays", visibility_policy: 0},
        );
        expect(state.user_topics).toEqual(make_user_topics({9: {dinner: "followed"}}));
        apply(state, {...event, topic_name: "dinner", visibility_policy: 0});
        expect(state.user_topics).toEqual({});
    });

    it("moves a topic out of and into the combined feed", () => {
        const state = make_app_state({
            messages: {
                5: make_channel_message({id: 5, topic: "Lunch"}),
                6: make_direct_message({id: 6}),
                7: make_channel_message({id: 7, topic: "dinner"}),
            },
            narrows: {combined_feed: loaded([5, 6, 7]), "topic:9:lunch": loaded([5])},
        });
        const event = {type: "user_topic", stream_id: 9, topic_name: "lunch", last_updated: 1};
        let effects = apply(state, {...event, visibility_policy: 1});
        expect(state.narrows["combined_feed"]?.message_ids).toEqual([6, 7]);
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([5]);
        expect(effects.stale_narrow_keys).toEqual(new Set());
        // Still out of the feed.
        effects = apply(state, {...event, visibility_policy: 1});
        expect(effects.stale_narrow_keys).toEqual(new Set());
        // Following it brings it back, and the feed may miss some of
        // its messages.
        effects = apply(state, {...event, visibility_policy: 3});
        expect(effects.stale_narrow_keys).toEqual(new Set(["combined_feed"]));
        // In the feed either way.
        effects = apply(state, {...event, visibility_policy: 0});
        expect(effects.stale_narrow_keys).toEqual(new Set());
    });

    it("moves a topic into and out of the followed topics", () => {
        const state = make_app_state({
            messages: {
                5: make_channel_message({id: 5, topic: "dinner"}),
                6: make_channel_message({id: 6, topic: "lunch"}),
                7: make_channel_message({id: 7, topic: "dinner"}),
            },
            user_topics: make_user_topics({9: {dinner: "followed"}}),
        });
        const followed = narrow_key({
            kind: "filter",
            terms: [{operator: "is", operand: "followed", negated: false}],
        });
        state.narrows[followed] = loaded([5, 7]);
        const event = {type: "user_topic", stream_id: 9, topic_name: "lunch", last_updated: 1};
        // The view may miss some of the topic's messages.
        let effects = apply(state, {...event, visibility_policy: 3});
        expect(state.narrows[followed].message_ids).toEqual([5, 6, 7]);
        expect(effects.stale_narrow_keys).toEqual(new Set([followed]));
        effects = apply(state, {...event, visibility_policy: 3});
        expect(effects.stale_narrow_keys).toEqual(new Set());
        effects = apply(state, {...event, visibility_policy: 0});
        expect(state.narrows[followed].message_ids).toEqual([5, 7]);
        expect(effects.stale_narrow_keys).toEqual(new Set());
    });

    it("shows unmuted topics of a muted channel in the combined feed", () => {
        const state = make_app_state({
            messages: {
                5: make_channel_message({id: 5, topic: "lunch"}),
                7: make_channel_message({id: 7, topic: "dinner"}),
            },
            narrows: {combined_feed: loaded([5, 7])},
            user_topics: make_user_topics({9: {lunch: "unmuted"}}),
        });
        apply(state, {
            type: "subscription",
            op: "update",
            stream_id: 9,
            property: "is_muted",
            value: true,
        });
        expect(state.narrows["combined_feed"]?.message_ids).toEqual([5]);
        const effects = apply(state, {
            type: "user_topic",
            stream_id: 9,
            topic_name: "lunch",
            last_updated: 1,
            visibility_policy: 0,
        });
        expect(state.narrows["combined_feed"]?.message_ids).toEqual([]);
        expect(effects.stale_narrow_keys).toEqual(new Set());
    });
});

describe("muted_users events", () => {
    it("replaces the muted users", () => {
        const state = make_app_state({muted_users: {8: 1_764_000_000, 12: 1_764_000_000}});
        apply(state, {
            type: "muted_users",
            muted_users: [
                {id: 12, timestamp: 1_764_000_000},
                {id: 20, timestamp: 1_764_000_001},
            ],
        });
        expect(state.muted_users).toEqual({12: 1_764_000_000, 20: 1_764_000_001});
    });
});

describe("onboarding_steps events", () => {
    it("replaces the one-time notices to show", () => {
        const state = make_app_state({one_time_notices: {intro_inbox_view_modal: true}});
        apply(state, {
            type: "onboarding_steps",
            onboarding_steps: [
                {type: "one_time_notice", name: "visibility_policy_banner"},
                {type: "one_time_action", name: "narrow_to_dm_with_welcome_bot_new_user"},
                {type: "hotspot", name: "intro_streams"},
            ],
        });
        expect(state.one_time_notices).toEqual({
            visibility_policy_banner: true,
            narrow_to_dm_with_welcome_bot_new_user: true,
        });
    });
});

describe("saved_snippets events", () => {
    const welcome = {id: 3, title: "Welcome", content: "Hi!", date_created: 1_764_000_000};

    it("adds, updates and removes snippets", () => {
        const state = make_app_state();
        apply(state, {type: "saved_snippets", op: "add", saved_snippet: welcome});
        expect(state.saved_snippets).toEqual({3: welcome});
        apply(state, {
            type: "saved_snippets",
            op: "update",
            saved_snippet: {...welcome, content: "Hello!"},
        });
        expect(state.saved_snippets[3]?.content).toBe("Hello!");
        apply(state, {type: "saved_snippets", op: "remove", saved_snippet_id: 3});
        expect(state.saved_snippets).toEqual({});
    });
});

describe("url_embed_data events", () => {
    it("keeps the last message rendered with website previews", () => {
        const state = make_app_state();
        apply(state, {
            type: "url_embed_data",
            content: "https://example.com/",
            rendered_content: "<p>Example</p>",
        });
        expect(state.url_embed_preview).toEqual({
            content: "https://example.com/",
            rendered_content: "<p>Example</p>",
        });
    });
});

describe("navigation_view events", () => {
    it("adds, updates and removes navigation views", () => {
        const state = make_app_state();
        apply(state, {
            type: "navigation_view",
            op: "add",
            navigation_view: {fragment: "inbox", is_pinned: false},
        });
        expect(state.navigation_views).toEqual({inbox: {fragment: "inbox", is_pinned: false}});
        apply(state, {
            type: "navigation_view",
            op: "update",
            fragment: "inbox",
            data: {is_pinned: true, name: null},
        });
        expect(state.navigation_views["inbox"]).toEqual({fragment: "inbox", is_pinned: true});
        apply(state, {
            type: "navigation_view",
            op: "update",
            fragment: "narrow/is/alerted",
            data: {is_pinned: true},
        });
        apply(state, {
            type: "navigation_view",
            op: "add",
            navigation_view: {fragment: "narrow/is/alerted", is_pinned: true, name: "Alerts"},
        });
        apply(state, {
            type: "navigation_view",
            op: "update",
            fragment: "narrow/is/alerted",
            data: {name: "Alert words"},
        });
        expect(state.navigation_views["narrow/is/alerted"]?.name).toBe("Alert words");
        apply(state, {type: "navigation_view", op: "remove", fragment: "inbox"});
        expect(Object.keys(state.navigation_views)).toEqual(["narrow/is/alerted"]);
    });
});

describe("presence events", () => {
    it("updates users' presence, keeping their server time", () => {
        const state = make_app_state({
            presences: {
                8: {active_timestamp: 100, idle_timestamp: 100, server_timestamp: 200},
            },
        });
        apply(state, {
            type: "presence",
            presences: {
                "8": {active_timestamp: 300, idle_timestamp: 300},
                "12": {idle_timestamp: 310},
            },
        });
        expect(state.presences).toEqual({
            8: {active_timestamp: 300, idle_timestamp: 300, server_timestamp: 200},
            12: {active_timestamp: undefined, idle_timestamp: 310, server_timestamp: 0},
        });
    });

    it("reads the legacy format of servers before feature level 419", () => {
        const state = make_app_state();
        apply(
            state,
            {
                type: "presence",
                user_id: 8,
                email: "hamlet@zulip.com",
                server_timestamp: 500,
                presence: {website: {client: "website", status: "active", timestamp: 490}},
            },
            {
                type: "presence",
                user_id: 12,
                email: "othello@zulip.com",
                server_timestamp: 500,
                presence: {website: {client: "website", status: "idle", timestamp: 480}},
            },
        );
        expect(state.presences).toEqual({
            8: {active_timestamp: 490, idle_timestamp: 490, server_timestamp: 500},
            12: {active_timestamp: undefined, idle_timestamp: 480, server_timestamp: 500},
        });
    });
});

describe("user_status events", () => {
    it("sets and clears a user's status text and emoji", () => {
        const state = make_app_state();
        apply(
            state,
            {type: "user_status", user_id: 8, status_text: "Out sick"},
            {type: "user_status", user_id: 8, emoji_name: "house", emoji_code: "1f3e0"},
            {
                type: "user_status",
                user_id: 12,
                emoji_name: "octopus",
                emoji_code: "realm_1",
                reaction_type: "realm_emoji",
            },
        );
        expect(state.user_status_texts).toEqual({8: "Out sick"});
        expect(state.user_status_emoji).toEqual({
            8: {emoji_name: "house", emoji_code: "1f3e0", reaction_type: "unicode_emoji"},
            12: {emoji_name: "octopus", emoji_code: "realm_1", reaction_type: "realm_emoji"},
        });
        apply(
            state,
            {type: "user_status", user_id: 8, status_text: "", emoji_name: ""},
            {type: "user_status", user_id: 12, away: false},
        );
        expect(state.user_status_texts).toEqual({});
        expect(state.user_status_emoji).toEqual({
            12: {emoji_name: "octopus", emoji_code: "realm_1", reaction_type: "realm_emoji"},
        });
    });
});

describe("realm events", () => {
    it("updates the realm's name, icon, topics policy and guest indicator", () => {
        const state = make_app_state();
        apply(
            state,
            {type: "realm", op: "update", property: "name", value: "Elsinore"},
            {type: "realm", op: "update", property: "topics_policy", value: "disable_empty_topic"},
            {type: "realm", op: "update", property: "topics_policy", value: "weird"},
            {type: "realm", op: "update", property: "description", value: "Castle"},
            {type: "realm", op: "update", property: "enable_guest_user_indicator", value: false},
            {type: "realm", op: "update", property: "presence_disabled", value: true},
            {type: "realm", op: "update", property: "waiting_period_threshold", value: 7},
            {
                type: "realm",
                op: "update_dict",
                property: "icon",
                data: {icon_url: "/icon.png", icon_source: "U"},
            },
            {
                type: "realm",
                op: "update_dict",
                property: "default",
                data: {allow_edit_history: true},
            },
            {
                type: "realm",
                op: "update_dict",
                property: "default",
                data: {max_file_upload_size_mib: 10},
            },
            {type: "heartbeat"},
        );
        expect(state.realm).toMatchObject({
            realm_name: "Elsinore",
            realm_icon_url: "/icon.png",
            realm_topics_policy: "disable_empty_topic",
            realm_enable_guest_user_indicator: false,
            realm_presence_disabled: true,
            realm_waiting_period_threshold: 7,
            max_file_upload_size_mib: 10,
        });
    });

    it("updates the same settings in a dict update, as the web app", () => {
        const state = make_app_state();
        apply(state, {
            type: "realm",
            op: "update_dict",
            property: "default",
            data: {
                name: "Elsinore",
                topics_policy: "disable_empty_topic",
                enable_guest_user_indicator: false,
                presence_disabled: true,
            },
        });
        expect(state.realm).toMatchObject({
            realm_name: "Elsinore",
            realm_topics_policy: "disable_empty_topic",
            realm_enable_guest_user_indicator: false,
            realm_presence_disabled: true,
        });
    });

    it("leaves the state alone when the organization is deactivated", () => {
        const state = make_app_state();
        const before = structuredClone(state);
        apply(state, {type: "realm", op: "deactivated", realm_id: 2});
        expect(state).toEqual(before);
    });
});

describe("demo organization events", () => {
    it("updates and clears the deletion date", () => {
        const state = make_app_state();
        const update = (value: unknown): Record<string, unknown> => ({
            type: "realm",
            op: "update_dict",
            property: "default",
            data: {demo_organization_scheduled_deletion_date: value},
        });
        apply(state, update(1_800_000_000));
        expect(state.realm.demo_organization_scheduled_deletion_date).toBe(1_800_000_000);
        apply(state, update("soon"));
        expect(state.realm.demo_organization_scheduled_deletion_date).toBe(1_800_000_000);
        apply(state, update(null));
        expect(state.realm.demo_organization_scheduled_deletion_date).toBeUndefined();
    });
});

describe("realm events for compose", () => {
    it("updates the code block language and the mention and DM permissions", () => {
        const state = make_app_state();
        const group = {direct_members: [8], direct_subgroups: [11]};
        apply(
            state,
            {type: "realm", op: "update", property: "default_code_block_language", value: "py"},
            {
                type: "realm",
                op: "update_dict",
                property: "default",
                data: {
                    can_mention_many_users_group: group,
                    direct_message_permission_group: 10,
                    direct_message_initiator_group: 12,
                },
            },
        );
        expect(state.realm).toMatchObject({
            realm_default_code_block_language: "py",
            realm_can_mention_many_users_group: group,
            realm_direct_message_permission_group: 10,
            realm_direct_message_initiator_group: 12,
        });
        apply(state, {
            type: "realm",
            op: "update_dict",
            property: "default",
            data: {
                default_code_block_language: 3,
                can_mention_many_users_group: "x",
                direct_message_permission_group: "x",
                direct_message_initiator_group: "x",
            },
        });
        expect(state.realm).toMatchObject({
            realm_default_code_block_language: "py",
            realm_can_mention_many_users_group: group,
            realm_direct_message_permission_group: 10,
            realm_direct_message_initiator_group: 12,
        });
    });
    it("updates the guest DM warning and who may subscribe others", () => {
        const state = make_app_state();
        apply(
            state,
            {type: "realm", op: "update", property: "enable_guest_user_dm_warning", value: false},
            {
                type: "realm",
                op: "update_dict",
                property: "default",
                data: {can_add_subscribers_group: 12},
            },
        );
        expect(state.realm).toMatchObject({
            realm_enable_guest_user_dm_warning: false,
            realm_can_add_subscribers_group: 12,
        });
        apply(
            state,
            {type: "realm", op: "update", property: "enable_guest_user_dm_warning", value: "x"},
            {
                type: "realm",
                op: "update_dict",
                property: "default",
                data: {can_add_subscribers_group: "x"},
            },
        );
        expect(state.realm).toMatchObject({
            realm_enable_guest_user_dm_warning: false,
            realm_can_add_subscribers_group: 12,
        });
    });
});

describe("realm events for GIFs", () => {
    it("updates the GIF rating policy, by its old name too", () => {
        const state = make_app_state();
        apply(state, {type: "realm", op: "update", property: "gif_rating_policy", value: 0});
        expect(state.realm.realm_gif_rating_policy).toBe(0);
        apply(state, {
            type: "realm",
            op: "update_dict",
            property: "default",
            data: {giphy_rating: 4},
        });
        expect(state.realm.realm_gif_rating_policy).toBe(4);
        apply(state, {type: "realm", op: "update", property: "gif_rating_policy", value: "x"});
        expect(state.realm.realm_gif_rating_policy).toBe(4);
    });
});

describe("realm events for channels", () => {
    it("updates who may create channels", () => {
        const state = make_app_state();
        const group = {direct_members: [8], direct_subgroups: [11]};
        apply(
            state,
            {type: "realm", op: "update", property: "enable_spectator_access", value: false},
            {
                type: "realm",
                op: "update_dict",
                property: "default",
                data: {
                    can_create_public_channel_group: group,
                    can_create_private_channel_group: 10,
                    can_create_web_public_channel_group: 12,
                    can_add_subscribers_group: 11,
                    can_manage_all_groups: group,
                },
            },
            // Values of the wrong type are ignored.
            {
                type: "realm",
                op: "update_dict",
                property: "default",
                data: {
                    enable_spectator_access: "x",
                    can_create_public_channel_group: "x",
                    can_create_private_channel_group: "x",
                    can_create_web_public_channel_group: "x",
                    can_add_subscribers_group: "x",
                    can_manage_all_groups: "x",
                },
            },
        );
        expect(state.realm).toMatchObject({
            realm_enable_spectator_access: false,
            realm_can_create_public_channel_group: group,
            realm_can_create_private_channel_group: 10,
            realm_can_create_web_public_channel_group: 12,
            realm_can_add_subscribers_group: 11,
            realm_can_manage_all_groups: group,
        });
    });
});

describe("realm events for invitations", () => {
    it("updates who may invite users and create invitation links", () => {
        const state = make_app_state();
        apply(
            state,
            {type: "realm", op: "update", property: "can_invite_users_group", value: 11},
            {
                type: "realm",
                op: "update_dict",
                property: "default",
                data: {create_multiuse_invite_group: {direct_members: [8], direct_subgroups: []}},
            },
        );
        expect(state.realm).toMatchObject({
            realm_can_invite_users_group: 11,
            realm_create_multiuse_invite_group: {direct_members: [8], direct_subgroups: []},
        });
    });
});

describe("realm events for user groups and invitations", () => {
    it("updates who may create and manage groups and invite users", () => {
        const state = make_app_state();
        apply(
            state,
            {
                type: "realm",
                op: "update_dict",
                property: "default",
                data: {
                    can_create_groups: 11,
                    can_manage_all_groups: {direct_members: [8], direct_subgroups: []},
                    can_invite_users_group: 10,
                    create_multiuse_invite_group: 12,
                    can_add_subscribers_group: 15,
                    can_access_all_users_group: 14,
                },
            },
            {
                type: "realm",
                op: "update",
                property: "welcome_message_custom_text",
                value: "Welcome to Elsinore!",
            },
            // Values of the wrong type are ignored.
            {type: "realm", op: "update", property: "can_create_groups", value: "x"},
            {type: "realm", op: "update", property: "welcome_message_custom_text", value: 3},
            {type: "default_streams", default_streams: [9, 11]},
        );
        expect(state.realm).toMatchObject({
            realm_can_create_groups: 11,
            realm_can_manage_all_groups: {direct_members: [8], direct_subgroups: []},
            realm_can_invite_users_group: 10,
            realm_create_multiuse_invite_group: 12,
            realm_can_add_subscribers_group: 15,
            realm_can_access_all_users_group: 14,
            realm_welcome_message_custom_text: "Welcome to Elsinore!",
            realm_default_streams: [9, 11],
        });
    });
});

describe("realm events for message editing", () => {
    it("updates who may edit, move and delete messages, and until when", () => {
        const state = make_app_state();
        apply(state, {
            type: "realm",
            op: "update_dict",
            property: "default",
            data: {
                allow_message_editing: false,
                message_content_edit_limit_seconds: null,
                message_content_delete_limit_seconds: 60,
                move_messages_within_stream_limit_seconds: null,
                move_messages_between_streams_limit_seconds: 120,
                can_delete_any_message_group: 12,
                can_delete_own_message_group: {direct_members: [8], direct_subgroups: []},
                can_move_messages_between_channels_group: 11,
                can_move_messages_between_topics_group: 14,
                can_resolve_topics_group: 12,
            },
        });
        const expected = {
            realm_allow_message_editing: false,
            realm_message_content_edit_limit_seconds: null,
            realm_message_content_delete_limit_seconds: 60,
            realm_move_messages_within_stream_limit_seconds: null,
            realm_move_messages_between_streams_limit_seconds: 120,
            realm_can_delete_any_message_group: 12,
            realm_can_delete_own_message_group: {direct_members: [8], direct_subgroups: []},
            realm_can_move_messages_between_channels_group: 11,
            realm_can_move_messages_between_topics_group: 14,
            realm_can_resolve_topics_group: 12,
        };
        expect(state.realm).toMatchObject(expected);
        apply(
            state,
            {type: "realm", op: "update", property: "allow_message_editing", value: "x"},
            {
                type: "realm",
                op: "update_dict",
                property: "default",
                data: {
                    message_content_edit_limit_seconds: "x",
                    can_delete_any_message_group: "x",
                },
            },
        );
        expect(state.realm).toMatchObject(expected);
        apply(state, {type: "realm", op: "update", property: "allow_message_editing", value: true});
        expect(state.realm.realm_allow_message_editing).toBe(true);
    });
});

describe("realm events for edit history", () => {
    it("updates the edit history visibility policy", () => {
        const state = make_app_state();
        apply(state, {
            type: "realm",
            op: "update",
            property: "message_edit_history_visibility_policy",
            value: "moves",
        });
        expect(state.realm.realm_message_edit_history_visibility_policy).toBe("moves");
        apply(state, {
            type: "realm",
            op: "update_dict",
            property: "default",
            data: {message_edit_history_visibility_policy: "none"},
        });
        expect(state.realm.realm_message_edit_history_visibility_policy).toBe("none");
        apply(state, {
            type: "realm",
            op: "update",
            property: "message_edit_history_visibility_policy",
            value: "sometimes",
        });
        expect(state.realm.realm_message_edit_history_visibility_policy).toBe("none");
    });
});

describe("realm events for read receipts", () => {
    it("turns read receipts off and on", () => {
        const state = make_app_state();
        apply(state, {
            type: "realm",
            op: "update_dict",
            property: "default",
            data: {enable_read_receipts: false},
        });
        expect(state.realm.realm_enable_read_receipts).toBe(false);
        apply(state, {type: "realm", op: "update", property: "enable_read_receipts", value: "x"});
        expect(state.realm.realm_enable_read_receipts).toBe(false);
        apply(state, {type: "realm", op: "update", property: "enable_read_receipts", value: true});
        expect(state.realm.realm_enable_read_receipts).toBe(true);
    });
});

describe("apply_events", () => {
    it("applies a mixed batch in order", () => {
        const state = make_app_state({narrows: {"topic:9:lunch": loaded([3])}});
        apply(
            state,
            message_event(server_stream_message({id: 41})),
            {
                type: "reaction",
                op: "add",
                message_id: 41,
                user_id: 8,
                emoji_name: "tada",
                emoji_code: "1f389",
                reaction_type: "unicode_emoji",
            },
            {type: "update_message_flags", op: "add", flag: "read", messages: [41], all: false},
        );
        expect(state.messages[41]).toMatchObject({is_read: true, reactions: [{user_id: 8}]});
        expect(state.narrows["topic:9:lunch"]?.message_ids).toEqual([3, 41]);
        expect(state.unread_message_ids).toEqual({});
    });

    it("works on a channel unknown to the combined feed", () => {
        const state = make_app_state({
            channels: {9: make_channel({stream_id: 9, is_muted: true})},
            narrows: {combined_feed: loaded([])},
        });
        apply(state, message_event(server_stream_message({id: 41})));
        expect(state.narrows["combined_feed"]?.message_ids).toEqual([]);
    });
});

describe("realm_emoji events", () => {
    const emoji = {
        id: "2",
        name: "my_emoji",
        source_url: "/user_avatars/2/emoji/images/2.png",
        still_url: null,
        deactivated: false,
        author_id: 11,
    };
    it("adds and deactivates custom emoji", () => {
        const state = make_app_state();
        apply(state, {type: "realm_emoji", op: "add", emoji});
        expect(state.realm_emoji).toEqual({"2": emoji});
        apply(
            state,
            {type: "realm_emoji", op: "update_one", emoji_id: "2", data: {deactivated: true}},
            {type: "realm_emoji", op: "update_one", emoji_id: "3", data: {deactivated: true}},
            {type: "realm_emoji", op: "update_one", emoji_id: "2", data: {}},
        );
        expect(state.realm_emoji["2"]?.deactivated).toBe(true);
    });

    it("replaces every custom emoji from an older server", () => {
        const state = make_app_state({realm_emoji: {"1": {...emoji, id: "1"}}});
        apply(state, {type: "realm_emoji", op: "update", realm_emoji: {"2": emoji}});
        expect(state.realm_emoji).toEqual({"2": emoji});
    });
});

describe("realm_linkifiers events", () => {
    it("replaces every linkifier", () => {
        const state = make_app_state({
            realm_linkifiers: [{id: 1, pattern: "#(?P<id>[0-9]+)", url_template: "/{id}"}],
        });
        const linkifier = {
            id: 2,
            pattern: "PR(?P<id>[0-9]+)",
            url_template: "https://example.com/{id}",
            example_input: null,
            reverse_template: "PR{id}",
            alternative_url_templates: ["https://example.com/pull/{id}"],
        };
        apply(state, {type: "realm_linkifiers", realm_linkifiers: [linkifier]});
        expect(state.realm_linkifiers).toEqual([linkifier]);
    });
});

describe("user_group events", () => {
    const group = {
        id: 30,
        name: "hamletcharacters",
        description: "Characters of Hamlet",
        members: [8],
        direct_subgroup_ids: [],
        is_system_group: false,
        can_mention_group: 9,
        deactivated: false,
        creator_id: 8,
        date_created: 1_796_053_969,
        can_add_members_group: {direct_members: [8], direct_subgroups: []},
        can_join_group: 9,
        can_leave_group: 15,
        can_manage_group: {direct_members: [8], direct_subgroups: []},
        can_remove_members_group: 9,
    };

    it("adds, updates and removes groups", () => {
        const state = make_app_state();
        apply(state, {type: "user_group", op: "add", group});
        expect(state.user_groups[30]?.name).toBe("hamletcharacters");
        apply(state, {
            type: "user_group",
            op: "update",
            group_id: 30,
            data: {
                name: "hamlet",
                description: "Who is who",
                can_mention_group: {direct_members: [11], direct_subgroups: []},
                deactivated: true,
                can_manage_group: 11,
                can_add_members_group: 12,
                can_remove_members_group: 13,
                can_join_group: 10,
                can_leave_group: {direct_members: [8], direct_subgroups: []},
            },
        });
        expect(state.user_groups[30]).toMatchObject({
            name: "hamlet",
            description: "Who is who",
            can_mention_group: {direct_members: [11], direct_subgroups: []},
            can_manage_group: 11,
            can_add_members_group: 12,
            can_remove_members_group: 13,
            can_join_group: 10,
            can_leave_group: {direct_members: [8], direct_subgroups: []},
            deactivated: true,
            creator_id: 8,
        });
        apply(state, {type: "user_group", op: "update", group_id: 30, data: {}});
        expect(state.user_groups[30]?.name).toBe("hamlet");
        apply(state, {type: "user_group", op: "remove", group_id: 30});
        expect(state.user_groups[30]).toBeUndefined();
    });

    it("takes a deactivated user out of all groups", () => {
        const state = make_app_state({
            user_groups: {
                30: make_user_group({id: 30, members: [8, 11]}),
                31: make_user_group({id: 31, members: [11]}),
            },
        });
        apply(state, {type: "realm_user", op: "update", person: {user_id: 8, is_active: false}});
        expect(state.user_groups[30]?.members).toEqual([11]);
        expect(state.user_groups[31]?.members).toEqual([11]);
        apply(
            state,
            {type: "realm_user", op: "update", person: {user_id: 8, is_active: true}},
            {type: "user_group", op: "add_members", group_id: 30, user_ids: [8]},
        );
        expect(state.user_groups[30]?.members).toEqual([11, 8]);
    });

    it("adds and removes members and subgroups once", () => {
        const state = make_app_state({user_groups: {30: make_user_group({id: 30, members: [8]})}});
        apply(
            state,
            {type: "user_group", op: "add_members", group_id: 30, user_ids: [8, 11]},
            {type: "user_group", op: "add_subgroups", group_id: 30, direct_subgroup_ids: [31, 32]},
            {type: "user_group", op: "add_subgroups", group_id: 30, direct_subgroup_ids: [31]},
        );
        expect(state.user_groups[30]?.members).toEqual([8, 11]);
        expect(state.user_groups[30]?.direct_subgroup_ids).toEqual([31, 32]);
        apply(
            state,
            {type: "user_group", op: "remove_members", group_id: 30, user_ids: [8]},
            {type: "user_group", op: "remove_subgroups", group_id: 30, direct_subgroup_ids: [31]},
            {type: "user_group", op: "add_members", group_id: 99, user_ids: [8]},
        );
        expect(state.user_groups[30]?.members).toEqual([11]);
        expect(state.user_groups[30]?.direct_subgroup_ids).toEqual([32]);
        expect(state.user_groups[99]).toBeUndefined();
    });
});

describe("filter narrows", () => {
    // "is:starred" alone is the Starred messages view.
    const starred = narrow_key({kind: "starred"});
    const unread = narrow_key({
        kind: "filter",
        terms: [{operator: "is", operand: "unread", negated: false}],
    });
    const reactions = narrow_key({
        kind: "filter",
        terms: [{operator: "has", operand: "reaction", negated: false}],
    });
    const search = narrow_key({
        kind: "filter",
        terms: [{operator: "search", operand: "lunch", negated: false}],
    });
    const tada = {emoji_name: "tada", emoji_code: "1f389", reaction_type: "unicode_emoji"};

    function filter_state(): AppState {
        return make_app_state({
            messages: {
                5: make_channel_message({id: 5, is_starred: true, reactions: []}),
                6: make_channel_message({id: 6, is_read: false, reactions: []}),
                7: make_channel_message({id: 7, reactions: []}),
            },
            narrows: {
                [starred]: loaded([5]),
                [unread]: loaded([6], true, true),
                [reactions]: loaded([], true, true),
                [search]: {
                    ...loaded([5, 7]),
                    search_matches: {
                        5: {match_content: "<p>a</p>", match_subject: "lunch"},
                        7: {match_content: "<p>b</p>", match_subject: "lunch"},
                    },
                },
            },
        });
    }

    it("follows starring, reading and reactions", () => {
        const state = filter_state();
        apply(
            state,
            {type: "update_message_flags", op: "add", flag: "starred", messages: [7], all: false},
            {
                type: "update_message_flags",
                op: "remove",
                flag: "starred",
                messages: [5],
                all: false,
            },
            {type: "update_message_flags", op: "add", flag: "read", messages: [6], all: false},
            {type: "reaction", op: "add", message_id: 7, user_id: 8, ...tada},
        );
        expect(state.narrows[starred]?.message_ids).toEqual([7]);
        expect(state.narrows[unread]?.message_ids).toEqual([]);
        expect(state.narrows[reactions]?.message_ids).toEqual([7]);
        apply(state, {
            type: "update_message_flags",
            op: "remove",
            flag: "read",
            messages: [5],
            message_details: {5: {type: "stream", stream_id: 9, topic: "lunch"}},
            all: false,
        });
        expect(state.narrows[unread]?.message_ids).toEqual([5]);
    });

    it("fetches starred views again for messages starred elsewhere", () => {
        const state = filter_state();
        const starred_in_denmark = narrow_key({
            kind: "filter",
            terms: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "is", operand: "starred", negated: false},
            ],
        });
        state.narrows[starred_in_denmark] = loaded([5]);
        // 7 is loaded, so it joins at once; 9 is not, and falls in
        // the loaded range.
        const effects = apply(state, {
            type: "update_message_flags",
            op: "add",
            flag: "starred",
            messages: [7, 9],
            all: false,
        });
        expect(state.narrows[starred]?.message_ids).toEqual([5, 7]);
        expect([...effects.stale_narrow_keys]).toEqual([starred, starred_in_denmark]);
        // 3 is older than the oldest loaded starred message.
        expect(
            apply(state, {
                type: "update_message_flags",
                op: "add",
                flag: "starred",
                messages: [3],
                all: false,
            }).stale_narrow_keys.size,
        ).toBe(0);
        expect(
            apply(state, {
                type: "update_message_flags",
                op: "remove",
                flag: "starred",
                messages: [9],
            }).stale_narrow_keys.size,
        ).toBe(0);
    });

    it("asks the server about new and edited messages in a search", () => {
        const state = filter_state();
        const effects = apply(state, message_event(server_stream_message({id: 41})), {
            type: "update_message",
            user_id: 8,
            edit_timestamp: 1_764_600_000,
            message_id: 7,
            message_ids: [7],
            flags: [],
            rendering_only: false,
            rendered_content: "<p>edited</p>",
            content: "edited",
        });
        // The client cannot tell, so it waits for the server.
        expect(state.narrows[search]?.message_ids).toEqual([5, 7]);
        expect(state.narrows[search]?.search_matches).toEqual({
            5: {match_content: "<p>a</p>", match_subject: "lunch"},
        });
        expect(effects.narrow_match_checks).toEqual(new Map([[search, new Set([41, 7])]]));
        // Narrows the client can check are not asked about.
        expect(state.narrows[starred]?.message_ids).toEqual([5]);
    });

    it("forgets the highlights of deleted messages", () => {
        const state = filter_state();
        apply(state, {
            type: "delete_message",
            message_ids: [7],
            message_type: "stream",
            stream_id: 9,
            topic: "lunch",
        });
        expect(state.narrows[search]?.message_ids).toEqual([5]);
        expect(Object.keys(state.narrows[search]?.search_matches ?? {})).toEqual(["5"]);
    });
});

describe("scheduled_messages events", () => {
    const server_scheduled = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
        scheduled_message_id: 70,
        type: "stream",
        to: 9,
        topic: "lunch",
        content: "Later",
        rendered_content: "<p>Later</p>",
        scheduled_delivery_timestamp: 1_764_600_000,
        failed: false,
        ...fields,
    });

    it("adds, updates and removes scheduled messages", () => {
        const state = make_app_state();
        apply(state, {
            type: "scheduled_messages",
            op: "add",
            scheduled_messages: [
                server_scheduled(),
                server_scheduled({scheduled_message_id: 71, type: "private", to: [12, 8]}),
            ],
        });
        expect(state.scheduled_messages[70]).toMatchObject({stream_id: 9, topic: "lunch"});
        expect(state.scheduled_messages[71]).toMatchObject({type: "private", user_ids: [8, 12]});
        apply(
            state,
            {
                type: "scheduled_messages",
                op: "update",
                scheduled_message: server_scheduled({content: "Sooner", failed: true}),
            },
            {
                type: "scheduled_messages",
                op: "update",
                scheduled_message: server_scheduled({scheduled_message_id: 99}),
            },
        );
        expect(state.scheduled_messages[70]).toMatchObject({content: "Sooner", failed: true});
        expect(state.scheduled_messages[99]).toBeUndefined();
        // A message can move from a topic to direct messages.
        apply(state, {
            type: "scheduled_messages",
            op: "update",
            scheduled_message: server_scheduled({type: "private", to: [8]}),
        });
        expect(state.scheduled_messages[70]).toEqual(expect.not.objectContaining({stream_id: 9}));
        expect(state.scheduled_messages[70]).toMatchObject({type: "private", user_ids: [8]});
        apply(state, {type: "scheduled_messages", op: "remove", scheduled_message_id: 70});
        expect(Object.keys(state.scheduled_messages)).toEqual(["71"]);
    });
});

describe("reminders events", () => {
    const server_reminder = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
        reminder_id: 17,
        type: "private",
        to: [11],
        content: "You requested a reminder for the following message.",
        rendered_content: "<p>You requested a reminder for the following message.</p>",
        scheduled_delivery_timestamp: 1_764_600_000,
        failed: false,
        reminder_target_message_id: 42,
        ...fields,
    });

    it("adds and removes reminders", () => {
        const state = make_app_state();
        apply(state, {
            type: "reminders",
            op: "add",
            reminders: [server_reminder(), server_reminder({reminder_id: 18, failed: true})],
        });
        expect(state.reminders[17]).toEqual({
            reminder_id: 17,
            content: "You requested a reminder for the following message.",
            rendered_content: "<p>You requested a reminder for the following message.</p>",
            scheduled_delivery_timestamp: 1_764_600_000,
            failed: false,
            reminder_target_message_id: 42,
        });
        expect(state.reminders[18]?.failed).toBe(true);
        apply(state, {type: "reminders", op: "remove", reminder_id: 17});
        expect(Object.keys(state.reminders)).toEqual(["18"]);
    });
});
