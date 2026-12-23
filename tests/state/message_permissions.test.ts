import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
    MOVE_LIMIT_BUFFER_SECONDS,
    can_delete_message,
    can_delete_topic,
    can_mark_as_unread,
    can_move_message,
    can_move_topic,
    can_post_messages_in_channel,
    can_rename_topic,
    can_resolve_topics,
    channels_for_move,
    is_channel_editable,
    is_content_editable,
    is_topic_editable,
} from "../../src/state/message_permissions.ts";
import type {AppState, ChannelMessage, Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";

// Seconds since the epoch at which the tests run.
const now = 1_764_500_000;

// The dev server's system groups. Iago (11) is an administrator,
// Hamlet (8) a member, and Polonius (13) a guest.
function make_state(fields: Partial<AppState> = {}): AppState {
    return make_app_state({
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago", role: 200}),
            13: make_user({user_id: 13, full_name: "Polonius", is_guest: true}),
        },
        user_groups: {
            9: make_user_group({id: 9, name: "role:nobody", is_system_group: true}),
            10: make_user_group({id: 10, name: "role:owners", is_system_group: true}),
            11: make_user_group({
                id: 11,
                name: "role:administrators",
                members: [11],
                direct_subgroup_ids: [10],
                is_system_group: true,
            }),
            12: make_user_group({
                id: 12,
                name: "role:moderators",
                direct_subgroup_ids: [11],
                is_system_group: true,
            }),
            14: make_user_group({
                id: 14,
                name: "role:members",
                members: [8],
                direct_subgroup_ids: [12],
                is_system_group: true,
            }),
            15: make_user_group({
                id: 15,
                name: "role:everyone",
                members: [13],
                direct_subgroup_ids: [14],
                is_system_group: true,
            }),
        },
        ...fields,
    });
}

function as_user(state: AppState, user_id: number): AppState {
    return {...state, current_user_id: user_id};
}

// A message sent this many seconds ago.
function sent_ago(seconds: number, fields: Partial<ChannelMessage> = {}): Message {
    return make_channel_message({id: 5, sender_id: 8, timestamp: now - seconds, ...fields});
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now * 1000);
});

afterEach(() => {
    vi.useRealTimers();
});

describe("is_content_editable", () => {
    it("lets the sender edit within the time limit", () => {
        const state = as_user(make_state(), 8);
        expect(is_content_editable(state, sent_ago(599))).toBe(true);
        expect(is_content_editable(state, sent_ago(600))).toBe(false);
        state.realm.realm_message_content_edit_limit_seconds = null;
        expect(is_content_editable(state, sent_ago(1_000_000))).toBe(true);
    });

    it("lets no one else edit, not even administrators", () => {
        expect(is_content_editable(as_user(make_state(), 11), sent_ago(10))).toBe(false);
    });

    it("follows the realm's setting", () => {
        const state = as_user(make_state(), 8);
        state.realm.realm_allow_message_editing = false;
        expect(is_content_editable(state, sent_ago(10))).toBe(false);
    });

    it("does not edit messages the server has not confirmed", () => {
        const state = as_user(make_state(), 8);
        expect(is_content_editable(state, sent_ago(10, {is_local_echo: true}))).toBe(false);
        expect(is_content_editable(state, sent_ago(10, {failed_request: true}))).toBe(false);
        // Nor while an edit of it is being saved.
        const {content, is_me_message, is_mentioned, ...rest} = sent_ago(10);
        const pending_edit = {
            content,
            is_me_message,
            is_mentioned,
            is_stream_wildcard_mentioned: rest.is_stream_wildcard_mentioned,
            is_topic_wildcard_mentioned: rest.is_topic_wildcard_mentioned,
        };
        expect(is_content_editable(state, sent_ago(10, {pending_edit}))).toBe(false);
    });

    it("does not edit polls and to-do lists", () => {
        const state = as_user(make_state(), 8);
        const submessages = [
            {id: 1, message_id: 1, sender_id: 8, msg_type: "widget", content: "{}"},
        ];
        expect(is_content_editable(state, sent_ago(10, {submessages}))).toBe(false);
    });
});

describe("is_topic_editable", () => {
    it("lets everyone move messages between topics within the time limit", () => {
        const state = make_state();
        const hamlet = as_user(state, 8);
        expect(is_topic_editable(hamlet, sent_ago(604_799))).toBe(true);
        expect(is_topic_editable(hamlet, sent_ago(604_800))).toBe(false);
        // Even guests, since the setting allows the everyone group.
        expect(is_topic_editable(as_user(state, 13), sent_ago(10))).toBe(true);
        state.realm.realm_move_messages_within_stream_limit_seconds = null;
        expect(is_topic_editable(as_user(state, 8), sent_ago(1_000_000))).toBe(true);
    });

    it("lets moderators move messages at any time", () => {
        expect(is_topic_editable(as_user(make_state(), 11), sent_ago(1_000_000))).toBe(true);
    });

    it("gives the move dialog a few more seconds", () => {
        const hamlet = as_user(make_state(), 8);
        const message = sent_ago(604_802);
        expect(is_topic_editable(hamlet, message)).toBe(false);
        expect(is_topic_editable(hamlet, message, MOVE_LIMIT_BUFFER_SECONDS)).toBe(true);
        expect(is_topic_editable(hamlet, sent_ago(604_806), MOVE_LIMIT_BUFFER_SECONDS)).toBe(false);
        expect(is_channel_editable(hamlet, message)).toBe(false);
        expect(is_channel_editable(hamlet, message, MOVE_LIMIT_BUFFER_SECONDS)).toBe(true);
    });

    it("moves messages of channels the user is not subscribed to", () => {
        const state = as_user(make_state(), 8);
        state.unsubscribed_channels[20] = make_channel_info({stream_id: 20});
        expect(is_topic_editable(state, sent_ago(10, {stream_id: 20}))).toBe(true);
        expect(is_channel_editable(state, sent_ago(10, {stream_id: 20}))).toBe(true);
    });

    it("allows the channel's groups when the realm's setting does not", () => {
        const state = make_state();
        state.realm.realm_can_move_messages_between_topics_group = 11;
        expect(is_topic_editable(as_user(state, 8), sent_ago(10))).toBe(false);
        state.channels[9]!.can_move_messages_within_channel_group = 14;
        expect(is_topic_editable(as_user(state, 8), sent_ago(10))).toBe(true);
        state.channels[9]!.can_move_messages_within_channel_group = 9;
        state.channels[9]!.can_administer_channel_group = {
            direct_members: [8],
            direct_subgroups: [],
        };
        expect(is_topic_editable(as_user(state, 8), sent_ago(10))).toBe(true);
    });

    it("does not let guests administer a channel", () => {
        const state = make_state();
        state.realm.realm_can_move_messages_between_topics_group = 9;
        state.channels[9]!.can_administer_channel_group = 15;
        expect(is_topic_editable(as_user(state, 13), sent_ago(10))).toBe(false);
        expect(is_topic_editable(as_user(state, 8), sent_ago(10))).toBe(true);
    });

    it("does not move direct messages, messages of unknown channels or of general chat only", () => {
        const state = as_user(make_state(), 11);
        expect(is_topic_editable(state, make_direct_message({id: 5}))).toBe(false);
        expect(is_topic_editable(state, sent_ago(10, {stream_id: 99}))).toBe(false);
        expect(is_topic_editable(state, sent_ago(10, {is_local_echo: true}))).toBe(false);
        state.channels[9] = make_channel({stream_id: 9, topics_policy: "empty_topic_only"});
        expect(is_topic_editable(state, sent_ago(10))).toBe(false);
    });
});

describe("is_channel_editable", () => {
    it("lets members move messages to other channels within the time limit", () => {
        const state = make_state();
        expect(is_channel_editable(as_user(state, 8), sent_ago(10))).toBe(true);
        expect(is_channel_editable(as_user(state, 8), sent_ago(604_800))).toBe(false);
        expect(is_channel_editable(as_user(state, 11), sent_ago(604_800))).toBe(true);
        state.realm.realm_move_messages_between_streams_limit_seconds = null;
        expect(is_channel_editable(as_user(state, 8), sent_ago(1_000_000))).toBe(true);
    });

    it("does not let guests, as the realm's setting excludes the everyone group", () => {
        const state = make_state();
        state.realm.realm_can_move_messages_between_channels_group = 15;
        expect(is_channel_editable(as_user(state, 13), sent_ago(10))).toBe(false);
        state.channels[9]!.can_move_messages_out_of_channel_group = 15;
        expect(is_channel_editable(as_user(state, 13), sent_ago(10))).toBe(true);
    });

    it("lets channel administrators move messages out", () => {
        const state = make_state();
        state.realm.realm_can_move_messages_between_channels_group = 9;
        expect(is_channel_editable(as_user(state, 8), sent_ago(10))).toBe(false);
        state.channels[9]!.can_administer_channel_group = 14;
        expect(is_channel_editable(as_user(state, 8), sent_ago(10))).toBe(true);
    });

    it("lets organization administrators administer every channel", () => {
        const state = make_state();
        state.realm.realm_can_move_messages_between_channels_group = 9;
        const channel = state.channels[9]!;
        channel.can_move_messages_out_of_channel_group = 9;
        channel.can_administer_channel_group = 9;
        expect(is_channel_editable(as_user(state, 8), sent_ago(10))).toBe(false);
        expect(is_channel_editable(as_user(state, 11), sent_ago(10))).toBe(true);
        expect(can_move_topic(as_user(state, 11), channel)).toBe(true);
    });

    it("does not move direct messages or messages of unknown channels", () => {
        const state = as_user(make_state(), 11);
        expect(is_channel_editable(state, make_direct_message({id: 5}))).toBe(false);
        expect(is_channel_editable(state, sent_ago(10, {stream_id: 99}))).toBe(false);
    });
});

describe("can_move_message", () => {
    it("allows a move of either kind", () => {
        const state = make_state();
        state.realm.realm_can_move_messages_between_topics_group = 9;
        expect(can_move_message(as_user(state, 8), sent_ago(10))).toBe(true);
        state.realm.realm_can_move_messages_between_channels_group = 9;
        expect(can_move_message(as_user(state, 8), sent_ago(10))).toBe(false);
        state.realm.realm_can_move_messages_between_topics_group = 15;
        expect(can_move_message(as_user(state, 8), sent_ago(10))).toBe(true);
    });
});

describe("can_delete_message", () => {
    it("lets administrators delete any message at any time", () => {
        const state = as_user(make_state(), 11);
        expect(can_delete_message(state, sent_ago(1_000_000))).toBe(true);
        expect(can_delete_message(state, make_direct_message({id: 5, sender_id: 8}))).toBe(true);
    });

    it("lets senders delete their own messages within the time limit", () => {
        const state = make_state();
        state.realm.realm_message_content_delete_limit_seconds = 600;
        const hamlet = as_user(state, 8);
        expect(can_delete_message(hamlet, sent_ago(599))).toBe(true);
        expect(can_delete_message(hamlet, sent_ago(600))).toBe(false);
        expect(can_delete_message(hamlet, sent_ago(10, {sender_id: 12}))).toBe(false);
        expect(can_delete_message(hamlet, sent_ago(10, {is_local_echo: true}))).toBe(false);
    });

    it("lets the owners of bots delete their bots' messages, as their own", () => {
        const state = make_state();
        state.realm.realm_message_content_delete_limit_seconds = 600;
        state.users[20] = make_user({user_id: 20, is_bot: true, bot_owner_id: 8});
        state.users[21] = make_user({user_id: 21, is_bot: true, bot_owner_id: 11});
        const hamlet = as_user(state, 8);
        expect(can_delete_message(hamlet, sent_ago(599, {sender_id: 20}))).toBe(true);
        expect(can_delete_message(hamlet, sent_ago(600, {sender_id: 20}))).toBe(false);
        expect(can_delete_message(hamlet, sent_ago(10, {sender_id: 21}))).toBe(false);
        state.realm.realm_can_delete_own_message_group = 9;
        expect(can_delete_message(hamlet, sent_ago(10, {sender_id: 20}))).toBe(false);
    });

    it("follows the channel's groups", () => {
        const state = make_state();
        state.realm.realm_can_delete_own_message_group = 9;
        const hamlet = as_user(state, 8);
        expect(can_delete_message(hamlet, sent_ago(10))).toBe(false);
        expect(can_delete_message(hamlet, make_direct_message({id: 5, sender_id: 8}))).toBe(false);
        state.channels[9]!.can_delete_own_message_group = 14;
        expect(can_delete_message(hamlet, sent_ago(10))).toBe(true);
        expect(can_delete_message(hamlet, sent_ago(10, {sender_id: 12}))).toBe(false);
        state.channels[9]!.can_delete_any_message_group = 14;
        expect(can_delete_message(hamlet, sent_ago(1_000_000, {sender_id: 12}))).toBe(true);
    });

    it("follows the groups of channels the user is not subscribed to", () => {
        const state = make_state();
        state.realm.realm_can_delete_own_message_group = 9;
        state.unsubscribed_channels[4] = make_channel_info({
            stream_id: 4,
            can_delete_own_message_group: 14,
        });
        const hamlet = as_user(state, 8);
        expect(can_delete_message(hamlet, sent_ago(10, {stream_id: 4}))).toBe(true);
        expect(can_delete_message(hamlet, sent_ago(10, {stream_id: 4, sender_id: 12}))).toBe(false);
        state.unsubscribed_channels[4].can_delete_any_message_group = 14;
        expect(can_delete_message(hamlet, sent_ago(10, {stream_id: 4, sender_id: 12}))).toBe(true);
    });

    it("does not let guests delete any message through the realm's setting", () => {
        const state = make_state();
        state.realm.realm_can_delete_any_message_group = 15;
        expect(can_delete_message(as_user(state, 13), sent_ago(10, {sender_id: 12}))).toBe(false);
    });
});

describe("messages in archived channels", () => {
    it("can no longer be edited or deleted, even by administrators", () => {
        const state = make_state();
        const channel = state.channels[9]!;
        channel.is_archived = true;
        state.archived_channels[9] = channel;
        Reflect.deleteProperty(state.channels, 9);
        expect(is_content_editable(as_user(state, 8), sent_ago(10))).toBe(false);
        expect(can_delete_message(as_user(state, 8), sent_ago(10))).toBe(false);
        expect(can_delete_message(as_user(state, 11), sent_ago(10))).toBe(false);
        expect(can_move_message(as_user(state, 11), sent_ago(10))).toBe(false);
        expect(can_delete_message(as_user(state, 11), make_direct_message({id: 5}))).toBe(true);
    });
});

describe("can_mark_as_unread", () => {
    it("offers read messages of subscribed channels and direct messages", () => {
        const state = make_state({unread_message_ids: {6: true}});
        expect(can_mark_as_unread(state, sent_ago(10))).toBe(true);
        expect(can_mark_as_unread(state, sent_ago(10, {id: 6}))).toBe(false);
        expect(can_mark_as_unread(state, sent_ago(10, {stream_id: 99}))).toBe(false);
        expect(can_mark_as_unread(state, sent_ago(10, {is_local_echo: true}))).toBe(false);
        expect(can_mark_as_unread(state, make_direct_message({id: 7}))).toBe(true);
    });

    it("offers read messages of archived channels the user is still subscribed to", () => {
        const state = make_state({
            archived_channels: {
                20: make_channel({stream_id: 20, is_archived: true}),
                21: make_channel_info({stream_id: 21, is_archived: true}),
            },
        });
        expect(can_mark_as_unread(state, sent_ago(10, {stream_id: 20}))).toBe(true);
        expect(can_mark_as_unread(state, sent_ago(10, {stream_id: 21}))).toBe(false);
    });
});

describe("can_resolve_topics", () => {
    it("follows the realm's setting, for guests too", () => {
        const state = make_state();
        const channel = state.channels[9]!;
        expect(can_resolve_topics(as_user(state, 13), channel)).toBe(true);
        state.realm.realm_can_resolve_topics_group = 11;
        expect(can_resolve_topics(as_user(state, 8), channel)).toBe(false);
        expect(can_resolve_topics(as_user(state, 11), channel)).toBe(true);
    });

    it("allows the channel's group when the realm's setting does not", () => {
        const state = make_state();
        state.realm.realm_can_resolve_topics_group = 9;
        const channel = state.channels[9]!;
        expect(can_resolve_topics(as_user(state, 8), channel)).toBe(false);
        channel.can_resolve_topics_group = {direct_members: [8], direct_subgroups: []};
        expect(can_resolve_topics(as_user(state, 8), channel)).toBe(true);
    });

    it("follows moving messages between topics before feature level 367", () => {
        const state = make_state();
        state.realm.realm_can_resolve_topics_group = undefined;
        state.realm.realm_can_move_messages_between_topics_group = 11;
        const channel = state.channels[9]!;
        expect(can_resolve_topics(as_user(state, 8), channel)).toBe(false);
        expect(can_resolve_topics(as_user(state, 11), channel)).toBe(true);
    });
});

describe("topic permissions", () => {
    it("moves topics out of the channel by the realm's and channel's settings", () => {
        const state = make_state();
        const channel = state.channels[9]!;
        expect(can_move_topic(as_user(state, 8), channel)).toBe(true);
        expect(can_move_topic(as_user(state, 13), channel)).toBe(false);
        state.realm.realm_can_move_messages_between_channels_group = 11;
        expect(can_move_topic(as_user(state, 8), channel)).toBe(false);
        channel.can_move_messages_out_of_channel_group = 14;
        expect(can_move_topic(as_user(state, 8), channel)).toBe(true);
    });

    it("renames topics, except in channels of general chat only", () => {
        const state = make_state();
        expect(can_rename_topic(as_user(state, 8), state.channels[9]!)).toBe(true);
        state.realm.realm_can_move_messages_between_topics_group = 11;
        expect(can_rename_topic(as_user(state, 8), state.channels[9]!)).toBe(false);
        const general_chat_only = make_channel({stream_id: 9, topics_policy: "empty_topic_only"});
        expect(can_rename_topic(as_user(state, 11), general_chat_only)).toBe(false);
    });

    it("lets only administrators delete topics", () => {
        const state = make_state();
        expect(can_delete_topic(as_user(state, 11))).toBe(true);
        expect(can_delete_topic(as_user(state, 8))).toBe(false);
        expect(can_delete_topic(as_user(state, 99))).toBe(false);
    });
});

describe("posting and starting topics", () => {
    it("follows who may post", () => {
        const state = as_user(make_state(), 8);
        const channel = state.channels[9]!;
        expect(can_post_messages_in_channel(state, channel)).toBe(true);
        channel.can_send_message_group = 11;
        expect(can_post_messages_in_channel(state, channel)).toBe(false);
        expect(can_post_messages_in_channel(as_user(state, 11), channel)).toBe(true);
    });

    it("lets others post to public and web-public channels, but not guests", () => {
        const state = as_user(make_state(), 8);
        const public_channel = make_channel_info({stream_id: 20});
        const private_channel = make_channel_info({stream_id: 21, invite_only: true});
        const web_public = make_channel_info({stream_id: 22, is_web_public: true});
        expect(can_post_messages_in_channel(state, public_channel)).toBe(true);
        expect(can_post_messages_in_channel(state, private_channel)).toBe(false);
        const guest = as_user(state, 13);
        expect(can_post_messages_in_channel(guest, public_channel)).toBe(false);
        expect(can_post_messages_in_channel(guest, web_public)).toBe(true);
    });

    it("lets those who may subscribe post to private channels with shared history", () => {
        const state = as_user(make_state(), 8);
        const channel = make_channel_info({stream_id: 21, invite_only: true});
        channel.can_subscribe_group = 14;
        expect(can_post_messages_in_channel(state, channel)).toBe(true);
        channel.history_public_to_subscribers = false;
        expect(can_post_messages_in_channel(state, channel)).toBe(false);
    });
});

describe("channels_for_move", () => {
    function names(state: AppState, topic = "lunch"): string[] {
        return channels_for_move(state, {stream_id: 9, topic}).map((channel) => channel.name);
    }

    function with_channels(): AppState {
        const state = as_user(make_state(), 8);
        state.channels = {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "announce"}),
        };
        state.unsubscribed_channels = {
            20: make_channel_info({stream_id: 20, name: "Rome"}),
            21: make_channel_info({stream_id: 21, name: "Secret", invite_only: true}),
            22: make_channel_info({stream_id: 22, name: "Lobby"}),
        };
        return state;
    }

    it("lists every channel the user may post to, subscribed ones first", () => {
        expect(names(with_channels())).toEqual(["announce", "Denmark", "Lobby", "Rome"]);
    });

    it("leaves out channels the user may not post to, but never the topic's own", () => {
        const state = with_channels();
        state.channels[9]!.can_send_message_group = 11;
        state.channels[10]!.can_send_message_group = 11;
        expect(names(state)).toEqual(["Denmark", "Lobby", "Rome"]);
    });

    it("leaves out channels that need another name, where the user may not rename", () => {
        const state = with_channels();
        state.realm.realm_can_move_messages_between_topics_group = 9;
        state.unsubscribed_channels[20]!.topics_policy = "empty_topic_only";
        state.unsubscribed_channels[22]!.topics_policy = "disable_empty_topic";
        expect(names(state)).toEqual(["announce", "Denmark", "Lobby"]);
        expect(names(state, "")).toEqual(["announce", "Denmark", "Rome"]);
        // Unless the user may rename topics in that channel.
        state.unsubscribed_channels[20]!.can_move_messages_within_channel_group = 14;
        expect(names(state)).toEqual(["announce", "Denmark", "Lobby", "Rome"]);
    });
});
