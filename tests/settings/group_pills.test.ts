import {describe, expect, it} from "vitest";

import {
    load_subscribers_of_channels,
    pill_of_suggestion,
    subscriber_suggestions,
    user_ids_of_pills,
} from "../../src/settings/group_pills.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

function make_state(): ReturnType<typeof make_app_state> {
    return make_app_state({
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago"}),
            12: make_user({user_id: 12, full_name: "Othello", is_active: false}),
        },
        user_groups: {
            9: make_user_group({id: 9, name: "role:nobody", is_system_group: true}),
            11: make_user_group({
                id: 11,
                name: "role:administrators",
                is_system_group: true,
                members: [11],
            }),
            14: make_user_group({
                id: 14,
                name: "role:members",
                is_system_group: true,
                members: [8, 12],
                direct_subgroup_ids: [11],
            }),
            15: make_user_group({
                id: 15,
                name: "role:everyone",
                is_system_group: true,
                direct_subgroup_ids: [14],
            }),
            16: make_user_group({id: 16, name: "role:internet", is_system_group: true}),
            30: make_user_group({id: 30, name: "hamletcharacters", members: [8]}),
            31: make_user_group({id: 31, name: "gone", deactivated: true}),
        },
    });
}

describe("subscriber pills", () => {
    it("offers users who are not subscribed, and groups", () => {
        const state = make_state();
        const items = subscriber_suggestions("", state, {
            pills: [],
            subscriber_ids: new Set([11]),
        });
        expect(items.map((item) => pill_of_suggestion(item))).toEqual([
            {type: "user_group", group_id: 14},
            {type: "user_group", group_id: 30},
            {type: "user", user_id: 8},
            {type: "user_group", group_id: 11},
            {type: "user_group", group_id: 15},
        ]);
    });

    it("suggests the best matches first, and only groups after @", () => {
        const state = make_state();
        const names = (query: string): string[] =>
            subscriber_suggestions(query, state, {
                pills: [],
                subscriber_ids: new Set(),
                include_channels: true,
            }).map((item) =>
                item.type === "user"
                    ? item.user.full_name
                    : item.type === "channel"
                      ? item.channel.name
                      : item.group.name,
            );
        state.users[13] = make_user({user_id: 13, full_name: "Hamlet"});
        state.users[17] = make_user({user_id: 17, full_name: "Adam Hamlet"});
        expect(names("hamlet")).toEqual([
            "Hamlet",
            "hamletcharacters",
            "Adam Hamlet",
            "King Hamlet",
        ]);
        expect(names("@hamlet")).toEqual(["hamletcharacters"]);
        expect(names("#d")).toEqual(["Denmark"]);
        // Channels the user is not in have subscribers to add, too.
        state.unsubscribed_channels[20] = make_channel_info({stream_id: 20, name: "design"});
        state.unsubscribed_channels[21] = make_channel_info({
            stream_id: 21,
            name: "dormant",
            is_archived: true,
        });
        expect(names("#d")).toEqual(["Denmark", "design"]);
    });

    it("expands groups into their active members", () => {
        const state = make_state();
        expect(
            user_ids_of_pills(
                [
                    {type: "user", user_id: 11},
                    {type: "user_group", group_id: 15},
                    {type: "user_group", group_id: 99},
                ],
                state,
            ),
        ).toEqual({active: [11, 8], deactivated: [12]});
    });
});

describe("load_subscribers_of_channels", () => {
    it("names a channel whose subscribers could not be loaded", async () => {
        const state = make_app_state({
            channels: {
                9: make_channel({stream_id: 9, name: "Denmark"}),
                10: make_channel({stream_id: 10, name: "Verona"}),
            },
            channel_subscribers: {9: {status: "loaded", subscribed: {}}},
        });
        const failed = await load_subscribers_of_channels([9, 10], state, {
            async load_channel_subscribers(channel_id) {
                await Promise.resolve();
                if (channel_id === 10) {
                    state.channel_subscribers[10] = {status: "failed", subscribed: {}};
                    throw new TypeError("Failed to fetch");
                }
            },
        });
        expect(failed).toBe("Verona");
    });
});
