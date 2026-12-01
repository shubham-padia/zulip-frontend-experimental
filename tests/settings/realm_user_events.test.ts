import {describe, expect, it} from "vitest";

import {apply_settings_events, build_settings_data} from "../../src/settings/settings_data.ts";

function raw_user(user_id: number, fields: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        user_id,
        full_name: `User ${user_id}`,
        email: `user${user_id}@zulip.com`,
        date_joined: "2026-01-01T00:00:00+00:00",
        is_imported_stub: false,
        ...fields,
    };
}

describe("realm_user events in settings data", () => {
    it("add users and change their fields", () => {
        const data = build_settings_data({realm_users: [raw_user(8)], realm_non_active_users: []});
        apply_settings_events(data, [
            {id: 1, type: "realm_user", op: "add", person: raw_user(9)},
            {id: 2, type: "realm_user", op: "add", person: raw_user(9)},
            {
                id: 3,
                type: "realm_user",
                op: "update",
                person: {
                    user_id: 8,
                    custom_profile_field: {id: 1, value: "Hi", rendered_value: "<p>Hi</p>"},
                },
            },
            {
                id: 4,
                type: "realm_user",
                op: "update",
                person: {user_id: 8, custom_profile_field: {id: 2, value: "x"}},
            },
            {
                id: 5,
                type: "realm_user",
                op: "update",
                person: {user_id: 8, custom_profile_field: {id: 2, value: null}},
            },
            {id: 6, type: "realm_user", op: "update", person: {user_id: 8, new_email: "a@b.c"}},
            {id: 7, type: "realm_user", op: "update", person: {user_id: 9, is_imported_stub: true}},
            {id: 8, type: "realm_user", op: "update", person: {user_id: 99, full_name: "No"}},
            {id: 9, type: "realm_user", op: "remove", person: {user_id: 9}},
        ]);
        expect(data["realm_users"]).toEqual([
            raw_user(8, {
                email: "a@b.c",
                profile_data: {"1": {value: "Hi", rendered_value: "<p>Hi</p>"}},
            }),
            raw_user(9, {is_imported_stub: true}),
        ]);
    });

    it("move users between the active and deactivated lists", () => {
        const data = build_settings_data({
            realm_users: [raw_user(8)],
            realm_non_active_users: [raw_user(9)],
        });
        apply_settings_events(data, [
            {id: 1, type: "realm_user", op: "update", person: {user_id: 8, is_active: false}},
            {id: 2, type: "realm_user", op: "update", person: {user_id: 9, is_active: true}},
            {id: 3, type: "realm_user", op: "update", person: {user_id: 9, is_active: true}},
        ]);
        expect(data["realm_users"]).toEqual([raw_user(9, {is_active: true})]);
        expect(data["realm_non_active_users"]).toEqual([raw_user(8, {is_active: false})]);
    });

    it("start from empty lists, and ignore events of another shape", () => {
        const data = build_settings_data({});
        apply_settings_events(data, [
            {id: 1, type: "realm_user", op: "update", person: {full_name: "X"}},
            {id: 2, type: "realm_user", op: "add", person: raw_user(5, {profile_data: 3})},
            {
                id: 3,
                type: "realm_user",
                op: "update",
                person: {user_id: 5, custom_profile_field: {id: 1, value: "v"}},
            },
        ]);
        expect(data["realm_users"]).toEqual([raw_user(5, {profile_data: {"1": {value: "v"}}})]);
        expect(data["realm_non_active_users"]).toEqual([]);
    });
});

describe("data export and invitation events", () => {
    it("keep the exports, the changed consents and a count of invitation changes", () => {
        const data = build_settings_data({});
        const exports = [{id: 1, export_time: 5}];
        apply_settings_events(data, [
            {id: 1, type: "realm_export", exports},
            {id: 2, type: "realm_export_consent", user_id: 8, consented: true},
            {id: 3, type: "realm_export_consent", user_id: 9, consented: false},
            {id: 4, type: "realm_export_consent", user_id: 9},
            {id: 5, type: "invites_changed"},
            {id: 6, type: "invites_changed"},
        ]);
        expect(data).toEqual({
            realm_exports: exports,
            export_consent_changes: {"8": true, "9": false},
            invites_changed_count: 2,
        });
    });
});
