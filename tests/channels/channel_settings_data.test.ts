import {describe, expect, it} from "vitest";

import {
    can_set_message_retention,
    channel_announcement_roles,
    channel_group_setting_config,
    channel_privacy,
    channel_privacy_options,
    find_channel,
    global_notification_value,
    is_default_channel,
    is_realm_admin,
    privacy_request_data,
    push_notifications_disabled,
    realm_message_retention_days,
    receives_notifications,
    retention_choice,
    retention_request_value,
} from "../../src/channels/channel_settings_data.ts";
import type {AppState} from "../../src/state/types.ts";
import {
    make_app_state,
    make_channel,
    make_channel_info,
    make_user,
    make_user_group,
} from "../fixtures/app_state.ts";

function state_with(settings_data: Record<string, unknown>, role = 400): AppState {
    return make_app_state({
        settings_data,
        users: {11: make_user({user_id: 11, full_name: "Iago", role})},
        user_groups: {
            14: make_user_group({id: 14, name: "role:members", members: [11]}),
            11: make_user_group({id: 11, name: "role:administrators", members: []}),
        },
    });
}

describe("find_channel", () => {
    it("finds subscribed, unsubscribed and archived channels", () => {
        const state = make_app_state({
            channels: {9: make_channel({stream_id: 9, name: "Denmark"})},
            unsubscribed_channels: {11: make_channel_info({stream_id: 11, name: "Scotland"})},
            archived_channels: {12: make_channel_info({stream_id: 12, name: "Old"})},
        });
        expect(find_channel(state, 9)?.name).toBe("Denmark");
        expect(find_channel(state, 11)?.name).toBe("Scotland");
        expect(find_channel(state, 12)?.name).toBe("Old");
        expect(find_channel(state, 13)).toBeUndefined();
    });
});

describe("channel privacy", () => {
    it("names a channel's privacy", () => {
        expect(channel_privacy(make_channel_info({stream_id: 1, is_web_public: true}))).toBe(
            "web_public",
        );
        expect(channel_privacy(make_channel_info({stream_id: 1, invite_only: true}))).toBe(
            "private",
        );
        expect(channel_privacy(make_channel_info({stream_id: 1}))).toBe("public");
    });

    it("offers the privacies the user may create, and the channel's own", () => {
        const state = state_with({});
        state.realm.realm_can_create_public_channel_group = 11;
        state.realm.realm_can_create_private_channel_group = 14;
        expect(channel_privacy_options(state, make_channel_info({stream_id: 1}))).toEqual([
            "public",
            "private",
        ]);
        const web_public = make_channel_info({stream_id: 1, is_web_public: true});
        expect(channel_privacy_options(state, web_public)).toEqual(["web_public", "private"]);
    });

    it("shares the history of public channels", () => {
        expect(privacy_request_data("public", false)).toEqual({
            is_private: false,
            is_web_public: false,
            history_public_to_subscribers: true,
        });
        expect(privacy_request_data("web_public", false)).toEqual({
            is_private: false,
            is_web_public: true,
            history_public_to_subscribers: true,
        });
        expect(privacy_request_data("private", false)).toEqual({
            is_private: true,
            is_web_public: false,
            history_public_to_subscribers: false,
        });
    });
});

describe("notifications", () => {
    it("follows the global settings until the channel has its own", () => {
        const state = state_with({
            user_settings: {
                enable_stream_desktop_notifications: true,
                enable_stream_audible_notifications: false,
            },
        });
        const channel = make_channel({stream_id: 9, desktop_notifications: null});
        expect(global_notification_value(state, "desktop_notifications")).toBe(true);
        expect(global_notification_value(state, "email_notifications")).toBe(false);
        expect(receives_notifications(state, channel, "desktop_notifications")).toBe(true);
        expect(
            receives_notifications(
                state,
                {...channel, audible_notifications: true},
                "audible_notifications",
            ),
        ).toBe(true);
    });

    it("knows when the organization turned off mobile notifications", () => {
        expect(push_notifications_disabled(state_with({}))).toBe(true);
        expect(
            push_notifications_disabled(state_with({realm_push_notifications_enabled: true})),
        ).toBe(false);
    });
});

describe("is_default_channel", () => {
    it("reads register's ids and events' channels", () => {
        expect(is_default_channel(state_with({realm_default_streams: [9, 10]}), 9)).toBe(true);
        expect(is_default_channel(state_with({realm_default_streams: [{stream_id: 10}]}), 9)).toBe(
            false,
        );
        expect(is_default_channel(state_with({realm_default_streams: [{stream_id: 9}]}), 9)).toBe(
            true,
        );
        expect(is_default_channel(state_with({}), 9)).toBe(false);
    });
});

describe("message retention", () => {
    it("shows the channel's value as a choice", () => {
        expect(retention_choice(null)).toBe("realm_default");
        expect(retention_choice(-1)).toBe("unlimited");
        expect(retention_choice(30)).toBe("custom_period");
    });

    it("sends whole numbers of days above 0", () => {
        expect(retention_request_value("realm_default", "")).toBe("realm_default");
        expect(retention_request_value("unlimited", "5")).toBe("unlimited");
        expect(retention_request_value("custom_period", " 30 ")).toBe(30);
        expect(retention_request_value("custom_period", "0")).toBeUndefined();
        expect(retention_request_value("custom_period", "1.5")).toBeUndefined();
        expect(retention_request_value("custom_period", "")).toBeUndefined();
    });

    it("lets only owners of unlimited plans change it", () => {
        expect(can_set_message_retention(state_with({zulip_plan_is_not_limited: true}, 100))).toBe(
            true,
        );
        expect(can_set_message_retention(state_with({zulip_plan_is_not_limited: true}, 200))).toBe(
            false,
        );
        expect(can_set_message_retention(state_with({zulip_plan_is_not_limited: false}, 100))).toBe(
            false,
        );
    });

    it("reads the organization's period", () => {
        expect(realm_message_retention_days(state_with({realm_message_retention_days: 60}))).toBe(
            60,
        );
        expect(realm_message_retention_days(state_with({}))).toBe(-1);
    });
});

describe("channel_group_setting_config", () => {
    it("reads the server's configuration of a channel setting", () => {
        const state = state_with({
            server_supported_permission_settings: {
                stream: {
                    can_send_message_group: {allow_everyone_group: true},
                    can_subscribe_group: {allow_everyone_group: false, allow_internet_group: true},
                },
            },
        });
        expect(channel_group_setting_config(state, "can_send_message_group")).toEqual({
            allow_everyone_group: true,
            allow_internet_group: false,
        });
        expect(channel_group_setting_config(state, "can_subscribe_group")).toEqual({
            allow_everyone_group: false,
            allow_internet_group: true,
        });
        expect(channel_group_setting_config(state_with({}), "can_subscribe_group")).toEqual({
            allow_everyone_group: false,
            allow_internet_group: false,
        });
    });
});

describe("is_realm_admin", () => {
    it("is true for owners and administrators", () => {
        expect(is_realm_admin(state_with({}, 100))).toBe(true);
        expect(is_realm_admin(state_with({}, 200))).toBe(true);
        expect(is_realm_admin(state_with({}, 300))).toBe(false);
    });
});

describe("channel_announcement_roles", () => {
    it("names the announcements sent to the channel", () => {
        const state = state_with({
            realm_new_stream_announcements_stream_id: 9,
            realm_signup_announcements_stream_id: 9,
            realm_zulip_update_announcements_stream_id: 10,
            realm_moderation_request_channel_id: 9,
        });
        expect(channel_announcement_roles(state, 9)).toEqual([
            "moderation_request",
            "new_stream",
            "signup",
        ]);
        expect(channel_announcement_roles(state, 10)).toEqual(["zulip_update"]);
    });
});
