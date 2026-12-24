import {describe, expect, it} from "vitest";

import type {Narrow} from "../../src/narrow_url.ts";
import {topic_popover_data} from "../../src/popovers/topic_popover_data.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";

// Iago (11) is an administrator, Hamlet (8) a member.
function make_state(current_user_id: number): AppState {
    return make_app_state({
        current_user_id,
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago", role: 200}),
        },
        user_groups: {
            9: make_user_group({id: 9, name: "role:nobody"}),
            11: make_user_group({id: 11, name: "role:administrators", members: [11]}),
            14: make_user_group({
                id: 14,
                name: "role:members",
                members: [8],
                direct_subgroup_ids: [11],
            }),
            15: make_user_group({id: 15, name: "role:everyone", direct_subgroup_ids: [14]}),
        },
    });
}

describe("topic_popover_data", () => {
    it("offers an administrator every action", () => {
        const state = make_state(11);
        expect(topic_popover_data(state, 9, "dinner", undefined)).toEqual({
            visibility_policy: undefined,
            visibility_options: ["muted", undefined, "followed"],
            is_topic_empty: false,
            groups: [
                ["mark_as_unread", "copy_link"],
                ["move", "resolve", "delete"],
            ],
        });
    });

    it("offers spectators only the topic's link", () => {
        const state = make_state(11);
        state.is_spectator = true;
        expect(topic_popover_data(state, 9, "dinner", undefined)).toMatchObject({
            visibility_options: [],
            groups: [["copy_link"]],
        });
    });

    it("follows the topic's unread messages, resolved state and policy", () => {
        const state = make_state(11);
        state.unread_topic_counts = {9: {lunch: 2}};
        state.user_topics = make_user_topics({9: {"✔ lunch": "followed"}});
        expect(topic_popover_data(state, 9, "✔ Lunch", undefined)).toMatchObject({
            visibility_policy: "followed",
            groups: [
                ["mark_as_unread", "copy_link"],
                ["move", "unresolve", "delete"],
            ],
        });
        expect(topic_popover_data(state, 9, "lunch", undefined)?.groups[0]).toEqual([
            "mark_as_read",
            "copy_link",
        ]);
    });

    it("offers unmuting in a muted channel, or for an unmuted topic", () => {
        const state = make_state(8);
        state.channels[9]!.is_muted = true;
        expect(topic_popover_data(state, 9, "lunch", undefined)?.visibility_options).toEqual([
            "muted",
            undefined,
            "unmuted",
            "followed",
        ]);
        state.channels[9]!.is_muted = false;
        state.user_topics = make_user_topics({9: {lunch: "unmuted"}});
        expect(topic_popover_data(state, 9, "lunch", undefined)?.visibility_options).toContain(
            "unmuted",
        );
    });

    it("offers renaming where the user may not move the topic out", () => {
        const state = make_state(8);
        state.realm.realm_can_move_messages_between_channels_group = 11;
        expect(topic_popover_data(state, 9, "lunch", undefined)?.groups[1]).toEqual([
            "rename",
            "resolve",
        ]);
        state.realm.realm_can_move_messages_between_topics_group = 11;
        state.realm.realm_can_resolve_topics_group = 9;
        expect(topic_popover_data(state, 9, "lunch", undefined)?.groups).toEqual([
            ["mark_as_unread", "copy_link"],
        ]);
    });

    it("never resolves general chat", () => {
        expect(topic_popover_data(make_state(11), 9, "", undefined)?.groups[1]).toEqual([
            "move",
            "delete",
        ]);
    });

    it("has the same menu for a channel the user is not subscribed to", () => {
        const state = make_state(11);
        const menu = topic_popover_data(state, 9, "lunch", undefined);
        state.unsubscribed_channels[9] = state.channels[9]!;
        Reflect.deleteProperty(state.channels, 9);
        expect(topic_popover_data(state, 9, "lunch", undefined)).toEqual(menu);
    });

    it("has no menu for a channel the user cannot see", () => {
        expect(topic_popover_data(make_state(11), 99, "lunch", undefined)).toBeUndefined();
    });

    it("offers only reading and the link in an archived channel", () => {
        const state = make_state(11);
        const channel = state.channels[9]!;
        channel.is_archived = true;
        state.archived_channels[9] = channel;
        Reflect.deleteProperty(state.channels, 9);
        expect(topic_popover_data(state, 9, "dinner", undefined)).toEqual({
            visibility_policy: undefined,
            visibility_options: [],
            is_topic_empty: false,
            groups: [["mark_as_unread", "copy_link"]],
        });
    });

    it("offers unstarring the topic's starred messages that the client has", () => {
        const state = make_state(11);
        state.messages = {
            30: make_channel_message({id: 30, stream_id: 9, topic: "Lunch"}),
            31: make_channel_message({id: 31, stream_id: 9, topic: "dinner"}),
        };
        // A starred message the client has not fetched counts for no
        // topic.
        state.starred_message_ids = {31: true, 40: true};
        expect(topic_popover_data(state, 9, "lunch", undefined)?.groups[0]).toEqual([
            "mark_as_unread",
            "copy_link",
        ]);
        state.starred_message_ids = {30: true, 40: true};
        expect(topic_popover_data(state, 9, "lunch", undefined)?.groups[0]).toEqual([
            "unstar_all",
            "mark_as_unread",
            "copy_link",
        ]);
        expect(topic_popover_data(state, 10, "lunch", undefined)?.groups[0]).not.toContain(
            "unstar_all",
        );
    });

    it("offers a summary where the server, the organization and the user allow it", () => {
        const offers = (settings_data: Record<string, unknown>, is_spectator = false): boolean => {
            const state = make_state(8);
            state.settings_data = settings_data;
            state.is_spectator = is_spectator;
            const data = topic_popover_data(state, 9, "lunch", undefined);
            return data?.groups[0]?.[0] === "summarize";
        };
        const allowed = {
            server_can_summarize_topics: true,
            realm_can_summarize_topics_group: 15,
            user_settings: {hide_ai_features: false},
        };
        expect(offers(allowed)).toBe(true);
        expect(offers({...allowed, server_can_summarize_topics: false})).toBe(false);
        expect(offers({...allowed, realm_can_summarize_topics_group: 9})).toBe(false);
        expect(offers({...allowed, user_settings: {hide_ai_features: true}})).toBe(false);
        expect(offers(allowed, true)).toBe(false);
    });

    it("says that a topic is empty only from its own view, once it found the oldest", () => {
        const state = make_state(11);
        const narrow: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
        state.narrows = {
            "topic:9:lunch": {
                message_ids: [],
                found_oldest: true,
                found_newest: true,
                loading: false,
                failed: false,
            },
        };
        expect(topic_popover_data(state, 9, "lunch", narrow)).toEqual({
            visibility_policy: undefined,
            visibility_options: ["muted", undefined, "followed"],
            is_topic_empty: true,
            groups: [],
        });
        expect(topic_popover_data(state, 9, "lunch", undefined)?.is_topic_empty).toBe(false);
        expect(
            topic_popover_data(state, 9, "lunch", {kind: "channel", channel_id: 9})?.is_topic_empty,
        ).toBe(false);
        expect(topic_popover_data(state, 9, "Lunch", narrow)?.is_topic_empty).toBe(false);
        state.narrows["topic:9:lunch"]!.found_oldest = false;
        expect(topic_popover_data(state, 9, "lunch", narrow)?.is_topic_empty).toBe(false);
        state.narrows["topic:9:lunch"]!.found_oldest = true;
        state.narrows["topic:9:lunch"]!.message_ids = [30];
        expect(topic_popover_data(state, 9, "lunch", narrow)?.is_topic_empty).toBe(false);
    });
});
