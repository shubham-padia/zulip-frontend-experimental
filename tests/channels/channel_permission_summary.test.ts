import {expect, it} from "vitest";

import {channel_permission_summary} from "../../src/channels/channel_permission_summary.ts";
import type {AppState, ChannelInfo} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_info} from "../fixtures/example_channel.ts";
import {make_system_group, make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

function make_state(): AppState {
    return make_app_state({
        users: {8: make_user({user_id: 8, full_name: "King Hamlet"})},
        user_groups: {
            ...make_system_group("nobody"),
            ...make_system_group("administrators"),
            ...make_system_group("members"),
            ...make_system_group("everyone"),
            40: make_user_group({id: 40, name: "design"}),
        },
    });
}

function summary(state: AppState, channel: ChannelInfo): Record<string, string> {
    return Object.fromEntries(
        channel_permission_summary(state, channel).map(({key, holders}) => [key, holders]),
    );
}

it("says who may do what", () => {
    const state = make_state();
    const nobody = {direct_members: [], direct_subgroups: []};
    const channel = make_channel_info({
        stream_id: 9,
        can_subscribe_group: nobody,
        can_add_subscribers_group: nobody,
        can_send_message_group: 15,
        // Everyone includes the administrators, but maybe not a group.
        can_create_topic_group: {direct_members: [8, 99], direct_subgroups: [11, 15, 40]},
        can_administer_channel_group: {direct_members: [], direct_subgroups: [40]},
    });
    expect(summary(state, channel)).toEqual({
        read: "Members, and guests who are subscribed",
        subscribe: "Everyone except guests",
        post: "Everyone including guests",
        start_topics: "Everyone including guests, design, King Hamlet, and Unknown user",
        manage: "Administrators and design",
    });

    channel.invite_only = true;
    channel.can_send_message_group = nobody;
    state.realm.zulip_feature_level = 440;
    expect(summary(state, channel)).toEqual({
        read: "Subscribers",
        subscribe: "Nobody",
        post: "Nobody",
        manage: "Administrators and design",
    });
    channel.invite_only = false;
    channel.is_web_public = true;
    expect(summary(state, channel)["read"]).toBe("Everyone on the internet");
});
