import {describe, expect, it} from "vitest";

import {
    get_channel_view_rows,
    get_inbox_data,
    row_in_search_results,
} from "../../src/inbox/inbox_util.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_folder} from "../fixtures/example_channel_folder.ts";
import {make_user} from "../fixtures/example_user.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";

// Unread messages in Denmark (9, pinned), Verona (10), Rome (11,
// muted) and Athens (12, pinned), and direct messages.
function make_state(fields: Partial<AppState> = {}): AppState {
    return make_app_state({
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago"}),
            12: make_user({user_id: 12, full_name: "Othello"}),
        },
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark", pin_to_top: true}),
            10: make_channel({stream_id: 10, name: "Verona"}),
            11: make_channel({stream_id: 11, name: "Rome", is_muted: true}),
            12: make_channel({stream_id: 12, name: "athens", pin_to_top: true}),
        },
        unread_message_ids: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((id) => [id, true])),
        unread_channel_messages: {
            1: {stream_id: 9, topic: "lunch"},
            2: {stream_id: 9, topic: "Lunch"},
            3: {stream_id: 9, topic: "dinner"},
            4: {stream_id: 10, topic: "castle"},
            5: {stream_id: 11, topic: "forum"},
            6: {stream_id: 12, topic: ""},
        },
        unread_direct_messages: {7: "8", 8: "8,12", 9: "8"},
        unread_mention_ids: {3: true, 8: true},
        ...fields,
    });
}

describe("get_inbox_data", () => {
    it("groups direct messages by conversation, newest first", () => {
        const {direct_messages} = get_inbox_data(make_state(), "unmuted_topics", "");
        expect(direct_messages).toEqual({
            unread_count: 3,
            has_unread_mention: true,
            rows: [
                {
                    key: "8",
                    user_ids: [8],
                    unread_count: 2,
                    has_unread_mention: false,
                    latest_message_id: 9,
                },
                {
                    key: "8,12",
                    user_ids: [8, 12],
                    unread_count: 1,
                    has_unread_mention: true,
                    latest_message_id: 8,
                },
            ],
        });
    });

    it("groups topics by channel, in pinned and other folders", () => {
        const {folders} = get_inbox_data(make_state(), "unmuted_topics", "");
        expect(folders.map((folder) => folder.id)).toEqual(["pinned", "other"]);
        const [pinned, other] = folders;
        // Sorted by name, ignoring case.
        expect(pinned!.channels.map((item) => item.channel.name)).toEqual(["athens", "Denmark"]);
        expect(pinned!.unread_count).toBe(4);
        expect(pinned!.has_unread_mention).toBe(true);
        const denmark = pinned!.channels[1]!;
        expect(denmark.unread_count).toBe(3);
        expect(denmark.has_unread_mention).toBe(true);
        // Topics differing in case are one, spelled as the newest
        // message; newest first.
        expect(denmark.topics.map((row) => [row.topic, row.unread_count])).toEqual([
            ["dinner", 1],
            ["Lunch", 2],
        ]);
        // The muted channel is left out of the standard view.
        expect(other!.channels.map((item) => item.channel.name)).toEqual(["Verona"]);
        expect(other!.has_unread_mention).toBe(false);
    });

    it("groups channels by channel folder, unless the user hides them", () => {
        const state = make_state({
            channel_folders: {
                1: make_channel_folder({id: 1, name: "Engineering", order: 2}),
                2: make_channel_folder({id: 2, name: "Design", order: 1, is_archived: true}),
            },
        });
        state.channels[10]!.folder_id = 1;
        state.channels[11]!.folder_id = 2;
        // A pinned channel stays with the pinned channels.
        state.channels[12]!.folder_id = 1;
        // A folder the client does not know counts as none.
        state.channels[13] = make_channel({stream_id: 13, name: "Lisbon", folder_id: 7});
        state.unread_channel_messages[10] = {stream_id: 13, topic: "trams"};
        state.unread_message_ids[10] = true;
        const folders = (): {id: unknown; name: string | undefined; channels: string[]}[] =>
            get_inbox_data(state, "all_topics", "").folders.map((folder) => ({
                id: folder.id,
                name: folder.name,
                channels: folder.channels.map((item) => item.channel.name),
            }));
        expect(folders()).toEqual([
            {id: "pinned", name: undefined, channels: ["athens", "Denmark"]},
            {id: 2, name: "Design", channels: ["Rome"]},
            {id: 1, name: "Engineering", channels: ["Verona"]},
            {id: "other", name: undefined, channels: ["Lisbon"]},
        ]);
        expect(get_inbox_data(state, "all_topics", "").folders[2]!.unread_count).toBe(1);

        state.settings_data = {user_settings: {web_inbox_show_channel_folders: false}};
        expect(folders()).toEqual([
            {id: "pinned", name: undefined, channels: ["athens", "Denmark"]},
            {id: "other", name: undefined, channels: ["Lisbon", "Verona", "Rome"]},
        ]);
    });

    it("puts muted channels last when they show", () => {
        const {folders} = get_inbox_data(make_state(), "all_topics", "");
        expect(folders[1]!.channels.map((item) => item.channel.name)).toEqual(["Verona", "Rome"]);
    });

    it("shows only followed topics, and their folders", () => {
        const state = make_state({user_topics: make_user_topics({10: {castle: "followed"}})});
        const {folders} = get_inbox_data(state, "followed_topics", "");
        expect(folders.map((folder) => folder.id)).toEqual(["other"]);
        expect(folders[0]!.channels[0]!.topics[0]).toMatchObject({
            topic: "castle",
            visibility_policy: "followed",
        });
    });

    it("leaves out muted topics and unknown channels", () => {
        const state = make_state({user_topics: make_user_topics({9: {lunch: "muted"}})});
        state.unread_channel_messages[10] = {stream_id: 99, topic: "gone"};
        const {folders} = get_inbox_data(state, "unmuted_topics", "");
        expect(folders[0]!.channels[1]!.topics.map((row) => row.topic)).toEqual(["dinner"]);
        expect(
            folders.flatMap((folder) => folder.channels.map((item) => item.channel.stream_id)),
        ).toEqual([12, 9, 10]);
    });

    it("shows the subscribed archived channels, as the web app does", () => {
        const state = make_state({
            archived_channels: {
                13: make_channel({stream_id: 13, name: "Elsinore", is_archived: true}),
                14: make_channel_info({stream_id: 14, name: "Paris", is_archived: true}),
            },
            unread_channel_messages: {
                1: {stream_id: 13, topic: "ghost"},
                2: {stream_id: 14, topic: "court"},
            },
        });
        const {folders} = get_inbox_data(state, "unmuted_topics", "");
        // Only Elsinore: the user is not subscribed to Paris.
        expect(
            folders.flatMap((folder) => folder.channels.map((item) => item.channel.name)),
        ).toEqual(["Elsinore"]);
        expect(folders[0]!.channels[0]!.channel.is_archived).toBe(true);
    });

    it("searches channel and topic names, and people's names", () => {
        const data = get_inbox_data(make_state(), "unmuted_topics", "den LUN");
        expect(data.folders.flatMap((folder) => folder.channels)).toMatchObject([
            {channel: {name: "Denmark"}, unread_count: 2, topics: [{topic: "Lunch"}]},
        ]);
        expect(data.direct_messages.rows).toEqual([]);
        // The section's count stays that of every conversation.
        expect(data.direct_messages.unread_count).toBe(3);

        const people = get_inbox_data(make_state(), "unmuted_topics", "othel");
        expect(people.direct_messages.rows.map((row) => row.key)).toEqual(["8,12"]);
        expect(people.folders).toEqual([]);

        const empty_topic = get_inbox_data(make_state(), "unmuted_topics", "general");
        expect(empty_topic.folders[0]!.channels[0]!.channel.name).toBe("athens");
    });

    it("matches every word of a search", () => {
        expect(row_in_search_results("", "anything")).toBe(true);
        expect(row_in_search_results("  ark  lun ", "Denmark lunch")).toBe(true);
        expect(row_in_search_results("ark tea", "Denmark lunch")).toBe(false);
    });
});

describe("get_channel_view_rows", () => {
    const topics = [
        {topic: "Lunch", max_message_id: 2},
        {topic: "castle", max_message_id: 1},
        {topic: "", max_message_id: 0},
    ];
    function rows_of(
        filter: Parameters<typeof get_channel_view_rows>[3],
        search = "",
        channel_id = 9,
    ): string[] {
        const state = make_state({
            user_topics: make_user_topics({
                9: {lunch: "followed", castle: "muted"},
                11: {lunch: "unmuted"},
            }),
            realm: {...make_state().realm, realm_empty_topic_display_name: "general chat"},
        });
        return get_channel_view_rows(
            state,
            state.channels[channel_id]!,
            topics,
            filter,
            search,
        ).map((row) => row.topic);
    }

    it("lists all topics, newest first, with their unread messages", () => {
        const state = make_state({user_topics: make_user_topics({9: {lunch: "followed"}})});
        expect(get_channel_view_rows(state, state.channels[9]!, topics, "all_topics", "")).toEqual([
            {
                key: "9:lunch",
                channel_id: 9,
                topic: "Lunch",
                unread_count: 2,
                has_unread_mention: false,
                latest_message_id: 2,
                visibility_policy: "followed",
            },
            {
                key: "9:castle",
                channel_id: 9,
                topic: "castle",
                unread_count: 0,
                has_unread_mention: false,
                latest_message_id: 1,
                visibility_policy: undefined,
            },
            {
                key: "9:",
                channel_id: 9,
                topic: "",
                unread_count: 0,
                has_unread_mention: false,
                latest_message_id: 0,
                visibility_policy: undefined,
            },
        ]);
        const with_mention = make_state({unread_mention_ids: {1: true, 4: true}});
        expect(
            get_channel_view_rows(
                with_mention,
                with_mention.channels[9]!,
                topics,
                "all_topics",
                "",
            ).map((row) => row.has_unread_mention),
        ).toEqual([true, false, false]);
    });

    it("filters topics as the web app's channel view", () => {
        expect(rows_of("all_topics")).toEqual(["Lunch", "castle", ""]);
        expect(rows_of("unmuted_topics")).toEqual(["Lunch", ""]);
        expect(rows_of("followed_topics")).toEqual(["Lunch"]);
        // A muted channel's topics are shown, unless muted.
        expect(rows_of("unmuted_topics", "", 11)).toEqual(["Lunch", "castle", ""]);
    });

    it("searches the channel's name and the topics' names", () => {
        expect(rows_of("all_topics", "cas")).toEqual(["castle"]);
        expect(rows_of("all_topics", "general")).toEqual([""]);
        expect(rows_of("all_topics", "denmark lu")).toEqual(["Lunch"]);
    });
});
