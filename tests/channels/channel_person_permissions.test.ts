import {expect, it} from "vitest";

import {channel_permission_sections} from "../../src/channels/channel_permission_sections.ts";
import {
    type CheckedChannel,
    person_check_notes,
    person_may,
} from "../../src/channels/channel_person_permissions.ts";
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

function make_channel(changes: Partial<CheckedChannel> = {}): CheckedChannel {
    return {
        privacy: "private",
        shares_history: true,
        has_only_general_chat: false,
        is_archived: false,
        value: () => nobody,
        ...changes,
    };
}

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
    {
        values = {},
        is_subscribed = true,
        ...changes
    }: {
        values?: Partial<Record<ChannelGroupSettingName, GroupSettingValue>>;
        is_subscribed?: boolean;
    } & Partial<Omit<CheckedChannel, "value">> = {},
): ChannelGroupSettingName[] {
    const channel = make_channel({...changes, value: (name) => values[name] ?? nobody});
    return channel_permission_sections()
        .flatMap((section) => section.fields.map(({name}) => name))
        .filter((name) => person_may(state, user, name, channel, is_subscribed));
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

it.each(["public", "web_public"] as const)(
    "lets everyone but guests subscribe to a %s channel",
    (privacy) => {
        const channel = {privacy, is_subscribed: false};
        expect(allowed_settings(make_state(), hamlet, channel)).toEqual(["can_subscribe_group"]);
        expect(allowed_settings(make_state(), polonius, channel)).toEqual([]);
    },
);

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
    expect(allowed_settings(make_state(), hamlet, {values: {[name]: HAMLETS_GROUP}})).toEqual(
        allowed,
    );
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
            values: {can_send_message_group: everyone, can_create_topic_group: everyone},
        }),
    ).toEqual(["can_send_message_group", "can_create_topic_group"]);
});

// Every setting of the channel and of the organization names everyone.
function make_open_state(): {
    state: AppState;
    values: Partial<Record<ChannelGroupSettingName, GroupSettingValue>>;
} {
    const state = make_state();
    state.realm.realm_can_move_messages_between_topics_group = everyone;
    state.realm.realm_can_move_messages_between_channels_group = everyone;
    state.realm.realm_can_resolve_topics_group = everyone;
    state.realm.realm_can_delete_any_message_group = everyone;
    state.realm.realm_can_delete_own_message_group = everyone;
    return {
        state,
        values: {
            can_send_message_group: everyone,
            can_create_topic_group: everyone,
            can_remove_subscribers_group: everyone,
            can_move_messages_within_channel_group: everyone,
            can_move_messages_out_of_channel_group: everyone,
            can_resolve_topics_group: everyone,
            can_delete_any_message_group: everyone,
            can_delete_own_message_group: everyone,
        },
    };
}

const MESSAGE_SETTINGS: ChannelGroupSettingName[] = [
    "can_send_message_group",
    "can_create_topic_group",
    "can_move_messages_within_channel_group",
    "can_move_messages_out_of_channel_group",
    "can_resolve_topics_group",
    "can_delete_any_message_group",
    "can_delete_own_message_group",
];

it("lets nobody act on a private channel's messages who cannot read them", () => {
    const {state, values} = make_open_state();
    expect(allowed_settings(state, hamlet, {values, is_subscribed: false})).toEqual([]);
    expect(allowed_settings(state, polonius, {values, is_subscribed: false})).toEqual([]);
    // Administrators still manage the channel and who is in it.
    expect(allowed_settings(state, iago, {values, is_subscribed: false})).toEqual([
        "can_remove_subscribers_group",
        "can_administer_channel_group",
    ]);
    expect(
        allowed_settings(state, hamlet, {
            values: {...values, can_administer_channel_group: HAMLETS_GROUP},
            is_subscribed: false,
        }),
    ).toEqual(["can_remove_subscribers_group", "can_administer_channel_group"]);

    expect(allowed_settings(state, polonius, {values})).toEqual(MESSAGE_SETTINGS);
    expect(allowed_settings(state, hamlet, {values})).toEqual(
        expect.arrayContaining([...MESSAGE_SETTINGS, "can_remove_subscribers_group"]),
    );
});

it("lets those act on a private channel's messages who may subscribe to it", () => {
    const {state, values} = make_open_state();
    const joinable = {...values, can_subscribe_group: HAMLETS_GROUP};
    expect(allowed_settings(state, hamlet, {values: joinable, is_subscribed: false})).toEqual(
        expect.arrayContaining(MESSAGE_SETTINGS),
    );
    // Posting takes a subscription where the history is not shared.
    const protected_channel = {is_subscribed: false, shares_history: false};
    const allowed = allowed_settings(state, hamlet, {values: joinable, ...protected_channel});
    expect(allowed).not.toContain("can_send_message_group");
    expect(allowed).not.toContain("can_create_topic_group");
    expect(allowed).toContain("can_delete_own_message_group");
    expect(allowed_settings(state, hamlet, {values: joinable, shares_history: false})).toContain(
        "can_send_message_group",
    );
});

it("lets guests act on the messages of public channels only when subscribed", () => {
    const {state, values} = make_open_state();
    const public_channel = {privacy: "public", is_subscribed: false} as const;
    expect(allowed_settings(state, polonius, {values, ...public_channel})).toEqual([]);
    expect(allowed_settings(state, hamlet, {values, ...public_channel})).toEqual(
        expect.arrayContaining(MESSAGE_SETTINGS),
    );
    // Those of a web-public channel they may read, and post there.
    expect(
        allowed_settings(state, polonius, {values, privacy: "web_public", is_subscribed: false}),
    ).toEqual(["can_send_message_group", "can_create_topic_group"]);
});

it("lets nobody act on the messages of an archived channel", () => {
    const {state, values} = make_open_state();
    expect(allowed_settings(state, iago, {values, is_archived: true})).toEqual([
        "can_add_subscribers_group",
        "can_remove_subscribers_group",
        "can_administer_channel_group",
    ]);
});

it("lets nobody start or change topics where all is general chat", () => {
    const {state, values} = make_open_state();
    expect(allowed_settings(state, iago, {values, has_only_general_chat: true})).toEqual([
        "can_add_subscribers_group",
        "can_remove_subscribers_group",
        "can_send_message_group",
        "can_move_messages_out_of_channel_group",
        "can_delete_any_message_group",
        "can_delete_own_message_group",
        "can_administer_channel_group",
    ]);
});

it.each<[string, typeof hamlet, Partial<CheckedChannel>, boolean, RegExp[]]>([
    ["an administrator outside", iago, {}, false, [/^They are not subscribed and cannot read/]],
    ["an administrator inside", iago, {}, true, []],
    ["a member and a public channel", hamlet, {privacy: "public"}, false, []],
    ["a guest and a public channel", polonius, {privacy: "public"}, false, [/^They are not subs/]],
    [
        "a guest and a web-public channel",
        polonius,
        {privacy: "web_public"},
        false,
        [/^Guests who are not subscribed cannot move/],
    ],
    [
        "a guest named to unsubscribe others",
        polonius,
        {value: () => everyone},
        true,
        [/^Guests can never unsubscribe/],
    ],
    [
        "an archived channel without shared history",
        iago,
        {is_archived: true, shares_history: false},
        true,
        [/^The channel is archived/],
    ],
    [
        "protected history",
        iago,
        {shares_history: false},
        true,
        [/^Even where allowed, they can only post while/],
    ],
    [
        "an archived channel",
        iago,
        {is_archived: true, has_only_general_chat: true},
        true,
        [/^The channel is archived/],
    ],
    ["general chat only", iago, {has_only_general_chat: true}, true, [/^All messages here go to/]],
])("tells what the permissions do not explain for %s", (_, user, changes, is_subscribed, notes) => {
    const shown = person_check_notes(make_state(), user, make_channel(changes), is_subscribed);
    expect(shown).toHaveLength(notes.length);
    for (const [index, note] of notes.entries()) {
        expect(shown[index]).toMatch(note);
    }
});
