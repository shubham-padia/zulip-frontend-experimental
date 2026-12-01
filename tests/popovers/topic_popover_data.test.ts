import {describe, expect, it} from "vitest";

import {topic_popover_data} from "../../src/popovers/topic_popover_data.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state, make_user, make_user_group} from "../fixtures/app_state.ts";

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
        expect(topic_popover_data(state, 9, "dinner")).toEqual({
            visibility_policy: undefined,
            visibility_options: ["muted", undefined, "followed"],
            groups: [
                ["mark_as_unread", "copy_link"],
                ["move", "resolve", "delete"],
            ],
        });
    });

    it("follows the topic's unread messages, resolved state and policy", () => {
        const state = make_state(11);
        state.unread_topic_counts = {9: {lunch: 2}};
        state.user_topics = {9: {"✔ lunch": "followed"}};
        expect(topic_popover_data(state, 9, "✔ Lunch")).toMatchObject({
            visibility_policy: "followed",
            groups: [
                ["mark_as_unread", "copy_link"],
                ["move", "unresolve", "delete"],
            ],
        });
        expect(topic_popover_data(state, 9, "lunch")?.groups[0]).toEqual([
            "mark_as_read",
            "copy_link",
        ]);
    });

    it("offers unmuting in a muted channel, or for an unmuted topic", () => {
        const state = make_state(8);
        state.channels[9]!.is_muted = true;
        expect(topic_popover_data(state, 9, "lunch")?.visibility_options).toEqual([
            "muted",
            undefined,
            "unmuted",
            "followed",
        ]);
        state.channels[9]!.is_muted = false;
        state.user_topics = {9: {lunch: "unmuted"}};
        expect(topic_popover_data(state, 9, "lunch")?.visibility_options).toContain("unmuted");
    });

    it("offers renaming where the user may not move the topic out", () => {
        const state = make_state(8);
        state.realm.realm_can_move_messages_between_channels_group = 11;
        expect(topic_popover_data(state, 9, "lunch")?.groups[1]).toEqual(["rename", "resolve"]);
        state.realm.realm_can_move_messages_between_topics_group = 11;
        state.realm.realm_can_resolve_topics_group = 9;
        expect(topic_popover_data(state, 9, "lunch")?.groups).toEqual([
            ["mark_as_unread", "copy_link"],
        ]);
    });

    it("never resolves general chat", () => {
        expect(topic_popover_data(make_state(11), 9, "")?.groups[1]).toEqual(["move", "delete"]);
    });

    it("has no menu for a channel the user is not subscribed to", () => {
        expect(topic_popover_data(make_state(11), 99, "lunch")).toBeUndefined();
    });
});
