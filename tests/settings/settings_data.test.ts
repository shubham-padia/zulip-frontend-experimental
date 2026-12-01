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
                unread_msgs: {},
                presences: {},
            }),
        ).toEqual({
            realm_name: "Zulip Dev",
            max_file_upload_size_mib: 25,
            server_name_changes_disabled: false,
            alert_words: ["lunch"],
            user_settings: {enter_sends: true},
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
        ]);
        expect(data).toEqual({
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
