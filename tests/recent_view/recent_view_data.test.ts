import {createRoot, createStore, flush, untrack} from "solid-js";
import {describe, expect, it} from "vitest";

import type {
    RecentConversation,
    RecentViewFilters,
} from "../../src/recent_view/recent_view_data.ts";
import {
    avatars_of,
    conversation_passes_filters,
    conversation_unread_count,
    create_recent_conversations,
    get_folder_filter_dropdown_options,
    get_recent_conversations,
    other_senders_tooltip,
    sort_recent_conversations,
    user_has_folders,
} from "../../src/recent_view/recent_view_data.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_folder} from "../fixtures/example_channel_folder.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";

// The current user is Iago (11).
function make_state(fields: Partial<AppState> = {}): AppState {
    return make_app_state({
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago"}),
            12: make_user({user_id: 12, full_name: "Othello"}),
        },
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
        },
        messages: {
            1: make_channel_message({id: 1, stream_id: 9, topic: "lunch", sender_id: 8}),
            2: make_channel_message({id: 2, stream_id: 9, topic: "Lunch", sender_id: 11}),
            3: make_channel_message({
                id: 3,
                stream_id: 9,
                topic: "lunch",
                sender_id: 8,
                timestamp: 150,
            }),
            4: make_channel_message({id: 4, stream_id: 10, topic: "castle", sender_id: 12}),
            5: make_direct_message({id: 5, recipient_ids: [11, 12], sender_id: 12}),
            6: make_channel_message({id: 6, stream_id: 9, topic: "dinner", sender_id: 8}),
        },
        unread_message_ids: {3: true, 4: true, 5: true},
        unread_channel_messages: {
            3: {stream_id: 9, topic: "lunch"},
            4: {stream_id: 10, topic: "castle"},
        },
        unread_direct_messages: {5: "12"},
        ...fields,
    });
}

const all_filters: RecentViewFilters = {
    include_dms: true,
    unread: false,
    participated: false,
    topics: "all_topics",
    folder: "any",
    search: "",
};

function keys(conversations: RecentConversation[]): string[] {
    return conversations.map((conversation) => conversation.key);
}

describe("get_recent_conversations", () => {
    it("groups messages by conversation, newest first", () => {
        const conversations = get_recent_conversations(make_state());
        expect(keys(conversations)).toEqual(["9:dinner", "dm:12", "10:castle", "9:lunch"]);
        expect(conversations[3]).toEqual({
            key: "9:lunch",
            kind: "topic",
            channel_id: 9,
            topic: "lunch",
            last_message_id: 3,
            last_timestamp: 150,
            participated: true,
            sender_ids: [8, 11],
        });
        expect(conversations[1]).toMatchObject({
            kind: "dm",
            user_ids: [12],
            participated: false,
            sender_ids: [12],
        });
    });

    it("names a conversation with oneself by the current user", () => {
        const state = make_state({
            messages: {1: make_direct_message({id: 1, recipient_ids: [11], sender_id: 11})},
        });
        expect(get_recent_conversations(state)[0]).toMatchObject({key: "dm:11", user_ids: [11]});
    });
});

describe("create_recent_conversations", () => {
    it("follows new, moved and deleted messages, and keeps what did not change", () => {
        const [state, set_state] = createStore(make_state());
        const {conversations, dispose} = createRoot((dispose_root) => ({
            conversations: create_recent_conversations(state),
            dispose: dispose_root,
        }));
        flush();
        const read = (): RecentConversation[] => untrack(conversations);
        const expect_up_to_date = (): void => {
            expect(read()).toEqual(untrack(() => get_recent_conversations(state)));
        };
        expect_up_to_date();
        const before = read();

        // Ids 3 and 67 are read together, and 1070 on its own.
        set_state((draft) => {
            for (const id of [67, 1070]) {
                draft.messages[id] = make_channel_message({id, stream_id: 9, topic: "lunch"});
            }
        });
        flush();
        expect_up_to_date();
        expect(keys(read())).toEqual(["9:lunch", "9:dinner", "dm:12", "10:castle"]);
        expect(read()[1]).toBe(before[0]);
        expect(read()[2]).toBe(before[1]);

        set_state((draft) => {
            const message = draft.messages[1070];
            if (message?.type === "stream") {
                message.topic = "supper";
            }
            Reflect.deleteProperty(draft.messages, 67);
        });
        flush();
        expect_up_to_date();
        expect(keys(read())).toEqual(["9:supper", "9:dinner", "dm:12", "10:castle", "9:lunch"]);
        dispose();
    });

    it("follows what changed while Recent conversations was closed", () => {
        const [state, set_state] = createStore(make_state());
        const open = (): RecentConversation[] =>
            createRoot((dispose) => {
                const conversations = create_recent_conversations(state);
                flush();
                const list = untrack(conversations);
                dispose();
                return list;
            });
        expect(keys(open())).toEqual(["9:dinner", "dm:12", "10:castle", "9:lunch"]);

        const newest_id = untrack(() => open()[0]!.last_message_id);
        set_state((draft) => {
            const message = draft.messages[newest_id];
            if (message?.type === "stream") {
                message.topic = "supper";
            }
            draft.messages[1070] = make_channel_message({id: 1070, stream_id: 9, topic: "lunch"});
        });
        flush();
        expect(open()).toEqual(untrack(() => get_recent_conversations(state)));
        expect(keys(open()).slice(0, 2)).toEqual(["9:lunch", "9:supper"]);
    });
});

describe("conversation_passes_filters", () => {
    function shown(filters: Partial<RecentViewFilters>, state = make_state()): string[] {
        return keys(
            get_recent_conversations(state).filter((conversation) =>
                conversation_passes_filters(conversation, {...all_filters, ...filters}, state),
            ),
        );
    }

    it("counts unread messages", () => {
        const state = make_state();
        const counts = get_recent_conversations(state).map((conversation) =>
            conversation_unread_count(conversation, state),
        );
        expect(counts).toEqual([0, 1, 1, 1]);
    });

    it("filters by direct messages, unread and participation", () => {
        expect(shown({})).toEqual(["9:dinner", "dm:12", "10:castle", "9:lunch"]);
        expect(shown({include_dms: false})).toEqual(["9:dinner", "10:castle", "9:lunch"]);
        expect(shown({unread: true})).toEqual(["dm:12", "10:castle", "9:lunch"]);
        expect(shown({participated: true})).toEqual(["9:lunch"]);
    });

    it("shows archived channels the user is subscribed to", () => {
        const state = make_state();
        state.archived_channels = {10: {...state.channels[10]!, is_archived: true}};
        delete state.channels[10];
        expect(shown({}, state)).toContain("10:castle");
        expect(shown({search: "verona"}, state)).toEqual(["10:castle"]);
        state.archived_channels = {10: make_channel_info({stream_id: 10, is_archived: true})};
        expect(shown({}, state)).not.toContain("10:castle");
    });

    it("filters topics by visibility", () => {
        expect(shown({topics: "unmuted_topics"})).toEqual(["9:dinner", "dm:12", "9:lunch"]);
        const state = make_state({user_topics: make_user_topics({9: {dinner: "followed"}})});
        expect(shown({topics: "followed_topics"}, state)).toEqual(["9:dinner", "dm:12"]);
    });

    it("filters by channel folder, hiding direct messages", () => {
        const state = make_state({
            channels: {
                9: make_channel({stream_id: 9, name: "Denmark", folder_id: 1}),
                10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
            },
        });
        expect(shown({folder: 1}, state)).toEqual(["9:dinner", "9:lunch"]);
        expect(shown({folder: "uncategorized"}, state)).toEqual(["10:castle"]);
        expect(shown({folder: 2}, state)).toEqual([]);
        expect(shown({folder: "any"}, state)).toHaveLength(4);
    });

    it("hides conversations only with muted users", () => {
        expect(shown({}, make_state({muted_users: {12: 1_764_000_000}}))).not.toContain("dm:12");
    });

    it("searches topics by words in any order, and people by name", () => {
        expect(shown({search: "lun den"})).toEqual(["9:lunch"]);
        expect(shown({search: "oth"})).toEqual(["dm:12"]);
        expect(shown({search: "  "})).toHaveLength(4);
    });

    it("searches the empty topic by its display name, and drops unknown channels", () => {
        const state = make_state({
            messages: {
                1: make_channel_message({id: 1, stream_id: 9, topic: ""}),
                2: make_channel_message({id: 2, stream_id: 99, topic: "gone"}),
            },
        });
        expect(shown({search: "general"}, state)).toEqual(["9:"]);
        expect(shown({}, state)).toEqual(["9:"]);
    });

    it.each([
        ["Recent topic", ["t", "T", "to", "ToP", "tOpi", "topic", "recent", "RECENT"], true],
        // In any order, each from the start of a word.
        ["Recent topic", ["topic recent", "to recen"], true],
        ["Recent topic", ["o", "ner opic", "?", ".*+?^${}()[]\\"], false],
        // Each word of the search needs a word of its own.
        ["pro PRs", ["pr pro"], true],
        ["pro PRs", ["pr pro pr pro"], false],
        ["one cow 2 cows", ["co cows"], true],
        ["one cow 2 cows", ["cows cows"], false],
        ["?at-start", ["?"], true],
        ["?", ["?"], true],
        [String.raw`\?`, ["?"], false],
        [String.raw`\x`, ["\\"], true],
        ["", ["general chat"], true],
    ])(
        "searches topics as in Zulip's test_search: %j for each of %j",
        (topic, searches, expected) => {
            const state = make_state({
                messages: {1: make_channel_message({id: 1, stream_id: 9, topic})},
            });
            for (const search of searches) {
                expect(shown({search}, state), search).toEqual(
                    expected ? [`9:${topic.toLowerCase()}`] : [],
                );
            }
        },
    );
});

describe("sort_recent_conversations", () => {
    function sorted(
        column: "channel" | "conversation" | "unread" | "time",
        descending: boolean,
        state = make_state(),
    ): string[] {
        return keys(
            sort_recent_conversations(get_recent_conversations(state), {column, descending}, state),
        );
    }

    it("sorts by time", () => {
        expect(sorted("time", true)).toEqual(["9:dinner", "dm:12", "10:castle", "9:lunch"]);
        expect(sorted("time", false)).toEqual(["9:lunch", "10:castle", "dm:12", "9:dinner"]);
    });

    it("sorts by channel, newest first within one", () => {
        expect(sorted("channel", false)).toEqual(["dm:12", "9:dinner", "9:lunch", "10:castle"]);
        expect(sorted("channel", true)).toEqual(["10:castle", "9:dinner", "9:lunch", "dm:12"]);
    });

    it("sorts by unread count, unread conversations first either way", () => {
        // Castle has two unread messages; lunch and the direct
        // messages one each; dinner none.
        const state = make_state({
            messages: {
                ...make_state().messages,
                7: make_channel_message({id: 7, stream_id: 10, topic: "castle", sender_id: 12}),
            },
            unread_topic_counts: {9: {lunch: 1}, 10: {castle: 2}},
        });
        expect(sorted("unread", true, state)).toEqual([
            "10:castle",
            "dm:12",
            "9:lunch",
            "9:dinner",
        ]);
        expect(sorted("unread", false, state)).toEqual([
            "9:lunch",
            "dm:12",
            "10:castle",
            "9:dinner",
        ]);
    });

    it("sorts by conversation name", () => {
        expect(sorted("conversation", false)).toEqual([
            "dm:12",
            "10:castle",
            "9:dinner",
            "9:lunch",
        ]);
    });

    it("sorts direct messages by the names of the others", () => {
        const state = make_state({
            messages: {
                1: make_direct_message({id: 1, recipient_ids: [11, 12]}),
                2: make_direct_message({id: 2, recipient_ids: [8, 11]}),
                3: make_direct_message({id: 3, recipient_ids: [8, 11, 12]}),
            },
        });
        const by_name = ["dm:8", "dm:8,12", "dm:12"];
        expect(sorted("conversation", false, state)).toEqual(by_name);
        expect(sorted("channel", true, state)).toEqual(by_name.toReversed());
    });
});

describe("avatars_of", () => {
    it("shows five senders, or four and a count", () => {
        expect(avatars_of([1, 2, 3, 4, 5])).toEqual({shown: [1, 2, 3, 4, 5], others: []});
        expect(avatars_of([1, 2, 3, 4, 5, 6])).toEqual({shown: [1, 2, 3, 4], others: [5, 6]});
    });
});

describe("other_senders_tooltip", () => {
    const users = Object.fromEntries(
        Array.from({length: 13}, (_, index) => [
            index + 1,
            make_user({user_id: index + 1, full_name: `User ${index + 1}`}),
        ]),
    );

    it("names the other senders, one per line", () => {
        const state = make_app_state({users, muted_users: {2: 1_764_000_000}});
        expect(other_senders_tooltip([1, 2], state)).toBe("User 1\nMuted user");
    });

    it("counts the senders past ten", () => {
        const state = make_app_state({users});
        expect(other_senders_tooltip([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], state)).toBe(
            [
                "User 1",
                "User 2",
                "User 3",
                "User 4",
                "User 5",
                "User 6",
                "User 7",
                "User 8",
                "User 9",
                "User 10",
                "and 2 others.",
            ].join("\n"),
        );
        expect(other_senders_tooltip([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], state)).toMatch(
            /\nand 1 other\.$/,
        );
    });
});

describe("get_folder_filter_dropdown_options", () => {
    const folders = {
        1: make_channel_folder({id: 1, name: "Frontend", order: 2}),
        2: make_channel_folder({id: 2, name: "Backend", order: 1}),
        3: make_channel_folder({id: 3, name: "Old", order: 0, is_archived: true}),
        4: make_channel_folder({id: 4, name: "Empty", order: 3}),
    };

    it("lists any folder, uncategorized, then folders with channels, in order", () => {
        const state = make_state({
            channels: {
                9: make_channel({stream_id: 9, name: "Denmark", folder_id: 1}),
                10: make_channel({stream_id: 10, name: "Verona"}),
            },
            unsubscribed_channels: {
                11: make_channel_info({stream_id: 11, name: "Rome", folder_id: 2}),
                12: make_channel_info({stream_id: 12, name: "Attic", folder_id: 3}),
            },
            channel_folders: folders,
        });
        expect(get_folder_filter_dropdown_options(state)).toEqual(["any", "uncategorized", 2, 1]);
        expect(user_has_folders(state)).toBe(true);
    });

    it("leaves out uncategorized when every channel is in a folder", () => {
        const state = make_state({
            channels: {9: make_channel({stream_id: 9, name: "Denmark", folder_id: 1})},
            channel_folders: folders,
        });
        expect(get_folder_filter_dropdown_options(state)).toEqual(["any", 1]);
    });

    it("is not shown when no subscribed channel is in a folder", () => {
        const state = make_state({
            unsubscribed_channels: {
                11: make_channel_info({stream_id: 11, name: "Rome", folder_id: 2}),
            },
            channel_folders: folders,
        });
        expect(user_has_folders(state)).toBe(false);
    });
});
