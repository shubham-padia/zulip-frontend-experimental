import {describe, expect, it} from "vitest";

import {
    can_undo_sending_to,
    forward_place_key,
    forward_place_name,
    get_forward_places,
} from "../../src/message_actions/forward_places.ts";
import {get_recent_conversations} from "../../src/recent_view/recent_view_data.ts";
import type {
    AppState,
    GroupSettingValue,
    Message,
    MessageRecipient,
} from "../../src/state/types.ts";
import {build_recency} from "../../src/typeahead/people_ranking.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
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
            13: make_user({user_id: 13, full_name: "Cordelia"}),
        },
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona"}),
        },
        messages: {
            1: make_channel_message({id: 1, stream_id: 9, topic: "lunch"}),
            2: make_channel_message({id: 2, stream_id: 10, topic: "castle"}),
            3: make_direct_message({id: 3, recipient_ids: [11, 12]}),
            4: make_direct_message({id: 4, recipient_ids: [8, 11, 12]}),
            5: make_channel_message({id: 5, stream_id: 9, topic: "dinner"}),
        },
        ...fields,
    });
}

function names(
    state: AppState,
    options: {query?: string; from?: Message; loaded?: number[]} = {},
): string[] {
    return get_forward_places({
        state,
        conversations: get_recent_conversations(state),
        get_recency: () => build_recency(state),
        query: options.query ?? "",
        from: options.from ?? make_channel_message({id: 1, stream_id: 9, topic: "Lunch"}),
        load_channel_topics(channel_id) {
            options.loaded?.push(channel_id);
        },
    }).map((place) => forward_place_name(place, state));
}

describe("get_forward_places", () => {
    it("lists the other conversations, newest first", () => {
        const state = make_state();
        expect(names(state)).toEqual(["dinner", "King Hamlet, Othello", "Othello", "castle"]);
        expect(names(state, {from: make_direct_message({id: 3, recipient_ids: [11, 12]})})).toEqual(
            ["dinner", "King Hamlet, Othello", "castle", "lunch"],
        );
    });

    it("leaves out where the user may not send", () => {
        const users = {
            ...make_state().users,
            12: make_user({user_id: 12, full_name: "Othello", is_active: false}),
        };
        expect(names(make_state({users}))).toEqual(["dinner", "castle"]);
        const channels = {
            9: make_channel({stream_id: 9, name: "Denmark", topics_policy: "empty_topic_only"}),
            10: make_channel({
                stream_id: 10,
                name: "Verona",
                can_send_message_group: {direct_members: [], direct_subgroups: []},
            }),
        };
        expect(names(make_state({channels}))).toEqual(["King Hamlet, Othello", "Othello"]);
    });

    it("offers the empty topic only where it can be used", () => {
        const messages = {6: make_channel_message({id: 6, stream_id: 9, topic: ""})};
        expect(names(make_state({messages}))).toEqual(["general chat"]);
        const channels = {
            9: make_channel({stream_id: 9, topics_policy: "disable_empty_topic"}),
        };
        expect(names(make_state({messages, channels}))).toEqual([]);
    });

    it("shows a muted topic only to who looks for it", () => {
        const state = make_state({
            user_topics: make_user_topics({9: {dinner: "muted"}}),
        });
        expect(names(state)).not.toContain("dinner");
        expect(names(state, {query: "din"})).toEqual(["dinner"]);
    });

    it("finds conversations, then people, then the topics of channels", () => {
        const state = make_state({
            topics: {
                9: [
                    {topic: "lunch", max_message_id: 1},
                    {topic: "old plans", max_message_id: 0},
                ],
            },
        });
        expect(names(state, {query: "o"})).toEqual([
            "King Hamlet, Othello",
            "Othello",
            "Iago",
            "Cordelia",
            "old plans",
        ]);
        // A person without a conversation yet, and the user.
        expect(names(state, {query: "cord"})).toEqual(["Cordelia"]);
        expect(names(state, {query: "iago"})).toEqual(["Iago"]);
        const loaded: number[] = [];
        expect(names(state, {query: " denmark ", loaded})).toEqual(["dinner", "old plans"]);
        expect(loaded).toEqual([9]);
    });

    it("does not load the topics of channels while many match", () => {
        const channels = Object.fromEntries(
            [9, 20, 21, 22].map((stream_id) => [
                stream_id,
                make_channel({stream_id, name: `team ${stream_id}`}),
            ]),
        );
        const state = make_state({channels});
        const loaded: number[] = [];
        names(state, {query: "team", loaded});
        expect(loaded).toEqual([]);
        names(state, {query: "team 2", loaded});
        expect(loaded).toEqual([20, 21, 22]);
    });
});

describe("a place", () => {
    const topic: MessageRecipient = {kind: "channel", channel_id: 9, topic: "Lunch"};

    it("has the key of its conversation", () => {
        expect(forward_place_key(topic, 11)).toBe(
            forward_place_key({kind: "channel", channel_id: 9, topic: "lunch"}, 11),
        );
        expect(forward_place_key({kind: "dm", user_ids: [12, 8]}, 11)).toBe("dm:8,12");
    });

    it("allows undo where the user may delete their own messages", () => {
        const nobody: GroupSettingValue = {direct_members: [], direct_subgroups: []};
        const iago = {direct_members: [11], direct_subgroups: []};
        const state_with = (group: GroupSettingValue): AppState =>
            make_state({
                realm: {
                    ...make_app_state().realm,
                    realm_can_delete_any_message_group: nobody,
                    realm_can_delete_own_message_group: group,
                },
            });
        const dm: MessageRecipient = {kind: "dm", user_ids: [8]};
        expect(can_undo_sending_to(dm, state_with(iago))).toBe(true);
        expect(can_undo_sending_to(topic, state_with(iago))).toBe(true);
        expect(can_undo_sending_to(dm, state_with(nobody))).toBe(false);
    });
});
