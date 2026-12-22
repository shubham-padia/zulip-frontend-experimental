import {assert, describe, expect, it} from "vitest";
import * as z from "zod/mini";

import {
    apply_settings_events,
    build_settings_data,
    read_setting,
    read_user_setting,
} from "../../src/settings/settings_data.ts";
import type {SettingsData} from "../../src/settings/settings_data.ts";

describe("build_settings_data", () => {
    it("keeps the fields the settings overlay reads", () => {
        expect(
            build_settings_data({
                realm_name: "Zulip Dev",
                max_file_upload_size_mib: 25,
                server_name_changes_disabled: false,
                alert_words: ["lunch"],
                user_settings: {enter_sends: true},
                user_topics: [],
                muted_users: [],
                unread_msgs: {},
                realm_users: [{user_id: 1}],
                realm_user_groups: [],
                presences: {},
            }),
        ).toEqual({
            realm_name: "Zulip Dev",
            max_file_upload_size_mib: 25,
            server_name_changes_disabled: false,
            alert_words: ["lunch"],
            user_settings: {enter_sends: true},
            realm_users: [{user_id: 1}],
            user_topics: [],
            muted_users: [],
        });
    });
});

describe("apply_settings_events", () => {
    it("applies realm updates, by property and by dict", () => {
        const data = build_settings_data({realm_name: "Old", realm_description: "a"});
        apply_settings_events(data, [
            {id: 1, type: "realm", op: "update", property: "name", value: "New"},
            {
                id: 2,
                type: "realm",
                op: "update_dict",
                property: "default",
                data: {description: "b", waiting_period_threshold: 3},
            },
        ]);
        expect(data).toEqual({
            realm_name: "New",
            realm_description: "b",
            realm_waiting_period_threshold: 3,
        });
    });

    it("keeps the register names of a plan or demo organization change", () => {
        const data = build_settings_data({
            max_file_upload_size_mib: 25,
            demo_organization_scheduled_deletion_date: 1_800_000_000,
        });
        apply_settings_events(data, [
            {
                id: 1,
                type: "realm",
                op: "update_dict",
                property: "default",
                data: {plan_type: 3, upload_quota_mib: null, max_file_upload_size_mib: 1024},
            },
            {
                id: 2,
                type: "realm",
                op: "update_dict",
                property: "default",
                data: {demo_organization_scheduled_deletion_date: null},
            },
        ]);
        expect(data).toEqual({
            realm_plan_type: 3,
            realm_upload_quota_mib: null,
            max_file_upload_size_mib: 1024,
            demo_organization_scheduled_deletion_date: null,
        });
    });

    it("ignores realm events of another shape", () => {
        const data = build_settings_data({realm_name: "Zulip"});
        apply_settings_events(data, [
            {id: 1, type: "realm", op: "deactivated", realm_id: 2},
            {id: 2, type: "realm", op: "update", property: 3},
        ]);
        expect(data).toEqual({realm_name: "Zulip"});
    });

    it("applies user settings and default user settings", () => {
        const data = build_settings_data({
            user_settings: {enter_sends: false},
        });
        apply_settings_events(data, [
            {id: 1, type: "user_settings", op: "update", property: "enter_sends", value: true},
            {
                id: 2,
                type: "realm_user_settings_defaults",
                op: "update",
                property: "emojiset",
                value: "text",
            },
            {id: 3, type: "user_settings", op: "update"},
            {id: 4, type: "realm_user_settings_defaults", op: "update"},
        ]);
        expect(data).toEqual({
            user_settings: {enter_sends: true},
            realm_user_settings_defaults: {emojiset: "text"},
        });
    });

    it("keeps whether the user has each call provider's token", () => {
        const data = build_settings_data({has_zoom_token: false, has_webex_token: true});
        expect(data).toEqual({has_zoom_token: false, has_webex_token: true});
        apply_settings_events(data, [
            {id: 1, type: "has_zoom_token", value: true},
            {id: 2, type: "has_webex_token", value: false},
            {id: 3, type: "has_google_meet_token", value: true},
            {id: 4, type: "has_zoom_token", value: "yes"},
        ]);
        expect(data).toEqual({
            has_zoom_token: true,
            has_webex_token: false,
            has_google_meet_token: true,
        });
    });

    it("replaces lists that each event sends whole", () => {
        const data = build_settings_data({});
        apply_settings_events(data, [
            {id: 1, type: "alert_words", alert_words: ["a"]},
            {id: 2, type: "realm_linkifiers", realm_linkifiers: [{id: 1}]},
            {id: 3, type: "realm_playgrounds", realm_playgrounds: [{id: 2}]},
            {id: 4, type: "default_streams", default_streams: [{stream_id: 3}]},
            {id: 5, type: "custom_profile_fields", fields: [{id: 4}]},
            {id: 6, type: "muted_users", muted_users: [{id: 8, timestamp: 1}]},
        ]);
        expect(data).toEqual({
            muted_users: [{id: 8, timestamp: 1}],
            alert_words: ["a"],
            realm_linkifiers: [{id: 1}],
            realm_playgrounds: [{id: 2}],
            realm_default_streams: [{stream_id: 3}],
            custom_profile_fields: [{id: 4}],
        });
    });

    it("keeps every channel the user can see from stream events", () => {
        const data = build_settings_data({
            streams: [
                {stream_id: 1, name: "Denmark", description: "", folder_id: null},
                {stream_id: 2, name: "Verona", description: "", folder_id: null},
            ],
        });
        apply_settings_events(data, [
            {id: 1, type: "stream", op: "create", streams: [{stream_id: 3, name: "Rome"}]},
            {id: 2, type: "stream", op: "create", streams: [{stream_id: 3, name: "Rome"}]},
            {
                id: 3,
                type: "stream",
                op: "update",
                stream_id: 1,
                name: "Denmark",
                property: "description",
                value: "Fish",
                rendered_description: "<p>Fish</p>",
            },
            {
                id: 4,
                type: "stream",
                op: "update",
                stream_id: 2,
                name: "Verona",
                property: "invite_only",
                value: false,
                history_public_to_subscribers: true,
                is_web_public: true,
            },
            {
                id: 5,
                type: "stream",
                op: "update",
                stream_id: 99,
                name: "Gone",
                property: "folder_id",
                value: 1,
            },
            {id: 6, type: "stream", op: "delete", stream_ids: [2]},
            {id: 7, type: "stream", op: "delete", streams: [{stream_id: 3}]},
            {id: 8, type: "stream", op: "delete"},
            {id: 9, type: "stream", op: "unknown"},
        ]);
        expect(data["streams"]).toEqual([
            {
                stream_id: 1,
                name: "Denmark",
                description: "Fish",
                rendered_description: "<p>Fish</p>",
                folder_id: null,
            },
        ]);
    });

    it("starts the channel list from a stream event if it is missing", () => {
        const data = build_settings_data({});
        apply_settings_events(data, [
            {id: 1, type: "stream", op: "create", streams: [{stream_id: 3, name: "Rome"}]},
        ]);
        expect(data["streams"]).toEqual([{stream_id: 3, name: "Rome"}]);
    });

    it("applies channel folder events", () => {
        const data = build_settings_data({
            channel_folders: [{id: 1, name: "Engineering", order: 0, is_archived: false}],
        });
        apply_settings_events(data, [
            {
                id: 1,
                type: "channel_folder",
                op: "add",
                channel_folder: {id: 2, name: "Design", order: 1, is_archived: false},
            },
            {
                id: 2,
                type: "channel_folder",
                op: "update",
                channel_folder_id: 1,
                data: {name: "Eng", description: "d", rendered_description: "<p>d</p>"},
            },
            {id: 3, type: "channel_folder", op: "update", channel_folder_id: 9, data: {}},
            {id: 4, type: "channel_folder", op: "reorder", order: [2, 1]},
            {id: 5, type: "channel_folder", op: "unknown"},
        ]);
        expect(data["channel_folders"]).toEqual([
            {
                id: 1,
                name: "Eng",
                order: 1,
                is_archived: false,
                description: "d",
                rendered_description: "<p>d</p>",
            },
            {id: 2, name: "Design", order: 0, is_archived: false},
        ]);
    });

    it("applies user_topic events to the user's topics", () => {
        const data = build_settings_data({
            user_topics: [
                {stream_id: 1, topic_name: "Lunch", last_updated: 10, visibility_policy: 1},
                {stream_id: 2, topic_name: "lunch", last_updated: 11, visibility_policy: 3},
            ],
        });
        const event = {id: 1, type: "user_topic", last_updated: 20};
        apply_settings_events(data, [
            {...event, stream_id: 1, topic_name: "lunch", visibility_policy: 2},
            {...event, stream_id: 2, topic_name: "LUNCH", visibility_policy: 0},
            {...event, stream_id: 3, topic_name: "", visibility_policy: 3},
            {...event, stream_id: 3},
        ]);
        expect(data["user_topics"]).toEqual([
            {stream_id: 1, topic_name: "lunch", last_updated: 20, visibility_policy: 2},
            {stream_id: 3, topic_name: "", last_updated: 20, visibility_policy: 3},
        ]);
        const empty = build_settings_data({});
        apply_settings_events(empty, [
            {...event, stream_id: 1, topic_name: "a", visibility_policy: 1},
        ]);
        expect(empty["user_topics"]).toEqual([
            {stream_id: 1, topic_name: "a", last_updated: 20, visibility_policy: 1},
        ]);
    });

    it("keeps what attachment events changed", () => {
        const data = build_settings_data({});
        const attachment = {id: 5, name: "a.txt", path_id: "2/a.txt", size: 3, create_time: 1};
        apply_settings_events(data, [
            {id: 1, type: "attachment", op: "add", attachment, upload_space_used: 3},
            {id: 2, type: "attachment", op: "remove", attachment: {id: 6}, upload_space_used: 2},
            {id: 3, type: "attachment", op: "update", attachment: {...attachment, size: 4}},
        ]);
        expect(data["attachment_changes"]).toEqual({
            by_id: {5: attachment, 6: null},
            upload_space_used: 2,
        });
    });

    it("keeps the subscriptions' notification settings", () => {
        const data = build_settings_data({
            subscriptions: [
                {stream_id: 9, desktop_notifications: null},
                {stream_id: 10, desktop_notifications: true},
            ],
        });
        apply_settings_events(data, [
            {
                id: 1,
                type: "subscription",
                op: "update",
                stream_id: 9,
                property: "desktop_notifications",
                value: false,
            },
            {
                id: 2,
                type: "subscription",
                op: "add",
                subscriptions: [
                    {stream_id: 10, desktop_notifications: false},
                    {stream_id: 11, push_notifications: true},
                ],
            },
            {id: 3, type: "subscription", op: "remove", subscriptions: [{stream_id: 9}]},
            {id: 4, type: "subscription", op: "peer_add", stream_ids: [10], user_ids: [8]},
        ]);
        expect(data).toEqual({
            subscriptions: [
                {stream_id: 10, desktop_notifications: false},
                {stream_id: 11, push_notifications: true},
            ],
        });
    });

    it("changes the list of subscriptions in place", () => {
        const data = build_settings_data({
            subscriptions: [{stream_id: 9}, {stream_id: 10}, {stream_id: 11}],
        });
        const list = data["subscriptions"];
        assert(Array.isArray(list));
        const kept: unknown = list[2];
        apply_settings_events(data, [
            {id: 1, type: "subscription", op: "remove", subscriptions: [{stream_id: 10}]},
            {id: 2, type: "subscription", op: "add", subscriptions: [{stream_id: 12}]},
        ]);
        expect(data["subscriptions"]).toBe(list);
        expect(list[1]).toBe(kept);
        expect(data["subscriptions"]).toEqual([{stream_id: 9}, {stream_id: 11}, {stream_id: 12}]);
    });

    it("starts a list of subscriptions if the register had none", () => {
        const data = build_settings_data({});
        apply_settings_events(data, [
            {id: 1, type: "subscription", op: "add", subscriptions: [{stream_id: 9}]},
        ]);
        expect(data).toEqual({subscriptions: [{stream_id: 9}]});
    });

    it("adds, changes and removes allowed domains", () => {
        const data = build_settings_data({
            realm_domains: [{domain: "zulip.com", allow_subdomains: false}],
        });
        apply_settings_events(data, [
            {
                id: 1,
                type: "realm_domains",
                op: "add",
                realm_domain: {domain: "acme.com", allow_subdomains: false},
            },
            {
                id: 2,
                type: "realm_domains",
                op: "change",
                realm_domain: {domain: "acme.com", allow_subdomains: true},
            },
            {id: 3, type: "realm_domains", op: "remove", domain: "zulip.com"},
            {id: 4, type: "realm_domains", op: "unknown"},
        ]);
        expect(data).toEqual({realm_domains: [{domain: "acme.com", allow_subdomains: true}]});

        const empty = build_settings_data({});
        apply_settings_events(empty, [
            {
                id: 5,
                type: "realm_domains",
                op: "add",
                realm_domain: {domain: "acme.com", allow_subdomains: false},
            },
        ]);
        expect(empty).toEqual({realm_domains: [{domain: "acme.com", allow_subdomains: false}]});
    });

    it("takes the version of a restarted server", () => {
        const data = build_settings_data({zulip_version: "11.4", zulip_merge_base: "11.4"});
        apply_settings_events(data, [
            {
                id: 1,
                type: "restart",
                zulip_version: "11.5",
                zulip_merge_base: "11.5",
                zulip_feature_level: 430,
                server_generation: 2,
            },
        ]);
        expect(data).toEqual({zulip_version: "11.5", zulip_merge_base: "11.5"});
    });

    it("skips events it has no handler for", () => {
        const data = build_settings_data({realm_name: "Zulip"});
        apply_settings_events(data, [{id: 1, type: "heartbeat"}, {id: 2}]);
        expect(data).toEqual({realm_name: "Zulip"});
    });
});

describe("read_setting", () => {
    it("reads a field of the expected shape", () => {
        const data = build_settings_data({
            realm_name: "Zulip",
            user_settings: {emojiset: "google"},
        });
        expect(read_setting(data, "realm_name", z.string())).toBe("Zulip");
        expect(read_setting(data, "realm_name", z.number())).toBeUndefined();
        expect(read_user_setting(data, "emojiset", z.string())).toBe("google");
        expect(read_user_setting(data, "emojiset", z.boolean())).toBeUndefined();
        expect(read_user_setting({}, "emojiset", z.string())).toBeUndefined();
    });
});

describe("the current user's profile", () => {
    const register = {
        user_id: 9,
        full_name: "Desdemona",
        avatar_source: "G",
        realm_users: [
            {user_id: 8, date_joined: "2026-01-01T00:00+00:00", profile_data: {}},
            {
                user_id: 9,
                date_joined: "2026-11-30T15:52+00:00",
                profile_data: {"1": {value: "+1 555 0100", rendered_value: "<p>+1</p>"}},
            },
        ],
    };

    it("keeps the user's join date and profile data from realm_users", () => {
        const data = build_settings_data(register);
        expect(data["date_joined"]).toBe("2026-11-30T15:52+00:00");
        expect(data["profile_data"]).toEqual({
            "1": {value: "+1 555 0100", rendered_value: "<p>+1</p>"},
        });
    });

    it("keeps empty profile data for a user without any", () => {
        const data = build_settings_data({user_id: 3, realm_users: [{user_id: 3}]});
        expect(data["profile_data"]).toEqual({});
    });

    it("applies realm_user updates of the current user", () => {
        const data = build_settings_data(register);
        apply_settings_events(data, [
            {
                id: 1,
                type: "realm_user",
                op: "update",
                person: {
                    user_id: 9,
                    avatar_source: "U",
                    avatar_url: "/a.png",
                    avatar_url_medium: "/a-medium.png",
                },
            },
            {type: "realm_user", op: "update", person: {user_id: 9, full_name: "Desi"}},
            {type: "realm_user", op: "update", person: {user_id: 9, role: 200}},
            {
                type: "realm_user",
                op: "update",
                person: {user_id: 9, custom_profile_field: {id: 1, value: null}},
            },
            {
                type: "realm_user",
                op: "update",
                person: {user_id: 9, custom_profile_field: {id: 2, value: "Hi"}},
            },
            {
                type: "realm_user",
                op: "update",
                person: {
                    user_id: 9,
                    custom_profile_field: {id: 3, value: "*a*", rendered_value: "<em>a</em>"},
                },
            },
        ]);
        expect(data).toMatchObject({
            full_name: "Desi",
            avatar_source: "U",
            avatar_url: "/a.png",
            avatar_url_medium: "/a-medium.png",
            is_owner: false,
            is_admin: true,
            is_moderator: false,
            is_guest: false,
            profile_data: {"2": {value: "Hi"}, "3": {value: "*a*", rendered_value: "<em>a</em>"}},
        });
    });

    it("ignores other users and other realm_user events", () => {
        const data = build_settings_data(register);
        // realm_user_events.ts keeps the user lists themselves.
        const own_fields = (): SettingsData => {
            const {realm_users: _users, realm_non_active_users: _non_active, ...rest} = data;
            return rest;
        };
        const before = structuredClone(own_fields());
        apply_settings_events(data, [
            {type: "realm_user", op: "update", person: {user_id: 8, full_name: "Hamlet"}},
            {type: "realm_user", op: "add", person: {user_id: 9, full_name: "Again"}},
            {type: "realm_user", op: "update", person: {full_name: "No id"}},
        ]);
        expect(own_fields()).toEqual(before);
    });
});
