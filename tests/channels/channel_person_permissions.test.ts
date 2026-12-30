import {expect, it} from "vitest";

import {channel_permission_sections} from "../../src/channels/channel_permission_sections.ts";
import type {ChannelPrivacy} from "../../src/channels/channel_permissions.ts";
import {person_may} from "../../src/channels/channel_person_permissions.ts";
import type {ChannelGroupSettingName} from "../../src/channels/channel_settings_data.ts";
import type {AppState, GroupSettingValue} from "../../src/state/types.ts";
import {ROLE_ADMINISTRATOR, ROLE_GUEST} from "../../src/user_roles.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_system_group, make_user_group, system_group_ids} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

const hamlet = make_user({user_id: 8});
const iago = make_user({user_id: 11, role: ROLE_ADMINISTRATOR});
const polonius = make_user({user_id: 13, role: ROLE_GUEST, is_guest: true});

const HAMLETS_GROUP = 40;
const {nobody, everyone} = system_group_ids;

// No setting of the organization allows anything.
function make_state(): AppState {
    const state = make_app_state({
        users: {8: hamlet, 11: iago, 13: polonius},
        user_groups: {
            ...make_system_group("nobody"),
            ...make_system_group("everyone", {members: [8, 11, 13]}),
            [HAMLETS_GROUP]: make_user_group({id: HAMLETS_GROUP, name: "design", members: [8]}),
        },
    });
    state.realm.realm_can_add_subscribers_group = nobody;
    state.realm.realm_can_move_messages_between_topics_group = nobody;
    state.realm.realm_can_move_messages_between_channels_group = nobody;
    state.realm.realm_can_resolve_topics_group = nobody;
    state.realm.realm_can_delete_any_message_group = nobody;
    state.realm.realm_can_delete_own_message_group = nobody;
    return state;
}

function allowed_settings(
    state: AppState,
    user: typeof hamlet,
    values: Partial<Record<ChannelGroupSettingName, GroupSettingValue>> = {},
    privacy: ChannelPrivacy = "private",
): ChannelGroupSettingName[] {
    return channel_permission_sections()
        .flatMap((section) => section.fields.map(({name}) => name))
        .filter((name) =>
            person_may(state, user, name, {privacy, value: (other) => values[other] ?? nobody}),
        );
}

it("lets nobody but administrators do anything without a permission", () => {
    const state = make_state();
    expect(allowed_settings(state, hamlet)).toEqual([]);
    expect(allowed_settings(state, iago)).toEqual([
        "can_add_subscribers_group",
        "can_remove_subscribers_group",
        "can_move_messages_within_channel_group",
        "can_move_messages_out_of_channel_group",
        "can_administer_channel_group",
    ]);
});

it("lets everyone subscribe to a public channel, and guests only to a web-public one", () => {
    const state = make_state();
    expect(allowed_settings(state, hamlet, {}, "public")).toEqual(["can_subscribe_group"]);
    expect(allowed_settings(state, polonius, {}, "public")).toEqual([]);
    expect(allowed_settings(state, polonius, {}, "web_public")).toEqual(["can_subscribe_group"]);
});

it.each<[ChannelGroupSettingName, ChannelGroupSettingName[]]>([
    ["can_subscribe_group", ["can_subscribe_group"]],
    ["can_add_subscribers_group", ["can_subscribe_group", "can_add_subscribers_group"]],
    ["can_remove_subscribers_group", ["can_remove_subscribers_group"]],
    ["can_send_message_group", ["can_send_message_group"]],
    // Starting a topic takes posting.
    ["can_create_topic_group", []],
    ["can_move_messages_within_channel_group", ["can_move_messages_within_channel_group"]],
    ["can_move_messages_out_of_channel_group", ["can_move_messages_out_of_channel_group"]],
    ["can_resolve_topics_group", ["can_resolve_topics_group"]],
    [
        "can_delete_any_message_group",
        ["can_delete_any_message_group", "can_delete_own_message_group"],
    ],
    ["can_delete_own_message_group", ["can_delete_own_message_group"]],
    [
        "can_administer_channel_group",
        [
            "can_add_subscribers_group",
            "can_remove_subscribers_group",
            "can_move_messages_within_channel_group",
            "can_move_messages_out_of_channel_group",
            "can_administer_channel_group",
        ],
    ],
])("knows what the channel's %s allows", (name, allowed) => {
    expect(allowed_settings(make_state(), hamlet, {[name]: HAMLETS_GROUP})).toEqual(allowed);
});

it("knows what the organization's settings allow", () => {
    const state = make_state();
    state.realm.realm_can_add_subscribers_group = HAMLETS_GROUP;
    state.realm.realm_can_move_messages_between_topics_group = HAMLETS_GROUP;
    state.realm.realm_can_move_messages_between_channels_group = HAMLETS_GROUP;
    state.realm.realm_can_resolve_topics_group = HAMLETS_GROUP;
    state.realm.realm_can_delete_own_message_group = HAMLETS_GROUP;
    expect(allowed_settings(state, hamlet)).toEqual([
        "can_add_subscribers_group",
        "can_move_messages_within_channel_group",
        "can_move_messages_out_of_channel_group",
        "can_resolve_topics_group",
        "can_delete_own_message_group",
    ]);
    state.realm.realm_can_delete_any_message_group = HAMLETS_GROUP;
    expect(allowed_settings(state, hamlet)).toContain("can_delete_any_message_group");
});

it("lets who may post start topics", () => {
    expect(
        allowed_settings(make_state(), polonius, {
            can_send_message_group: everyone,
            can_create_topic_group: everyone,
        }),
    ).toEqual(["can_send_message_group", "can_create_topic_group"]);
});
