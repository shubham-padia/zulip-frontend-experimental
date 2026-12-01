import {describe, expect, it} from "vitest";
import * as z from "zod/mini";

import {
    apply_settings_events,
    build_settings_data,
    read_setting,
    read_user_setting,
} from "../../src/settings/settings_data.ts";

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
                presences: {},
            }),
        ).toEqual({
            realm_name: "Zulip Dev",
            max_file_upload_size_mib: 25,
            server_name_changes_disabled: false,
            alert_words: ["lunch"],
            user_settings: {enter_sends: true},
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
