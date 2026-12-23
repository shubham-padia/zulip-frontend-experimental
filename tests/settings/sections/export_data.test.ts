import {describe, expect, it} from "vitest";

import type {RealmExport} from "../../../src/settings/api/organization.ts";
import {
    current_consents,
    current_exports,
    export_type_description,
    export_type_options,
    normalize_export_type,
    unusable_users,
} from "../../../src/settings/sections/export_data.ts";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_user} from "../../fixtures/example_user.ts";

const realm_export: RealmExport = {
    id: 1,
    acting_user_id: 11,
    export_time: 100,
    export_url: null,
    deleted_timestamp: null,
    failed_timestamp: null,
    pending: true,
    export_type: "public",
};

describe("export_data", () => {
    it("describes export types, including the old numbers", () => {
        expect(export_type_description("public")).toBe("Public data");
        expect(export_type_description("full_with_consent")).toBe(
            "Public and private data (with consent)",
        );
        expect(export_type_description("full_without_consent")).toBe("All public and private data");
        expect(normalize_export_type(1)).toBe("public");
        expect(normalize_export_type(undefined)).toBe("public");
        expect(normalize_export_type(2)).toBe("full_with_consent");
        expect(normalize_export_type("full_with_consent")).toBe("full_with_consent");
        expect(normalize_export_type(3)).toBe("full_without_consent");
        expect(normalize_export_type("full_without_consent")).toBe("full_without_consent");
    });

    it("offers export without consent only to owners who may", () => {
        expect(export_type_options({}, true)).toEqual(["public", "full_with_consent"]);
        expect(export_type_options({realm_owner_full_content_access: true}, false)).toEqual([
            "public",
            "full_with_consent",
        ]);
        expect(export_type_options({realm_owner_full_content_access: true}, true)).toEqual([
            "public",
            "full_without_consent",
        ]);
    });

    it("prefers the exports of the last event", () => {
        expect(current_exports({}, undefined)).toBeUndefined();
        expect(current_exports({}, [realm_export])).toEqual([realm_export]);
        const done = {...realm_export, pending: false, export_url: "/export.tar.gz"};
        expect(current_exports({realm_exports: [done]}, [realm_export])).toEqual([done]);
    });

    it("applies consent changes to active humans", () => {
        const state = make_app_state({
            users: {
                8: make_user({user_id: 8}),
                9: make_user({user_id: 9, is_active: false}),
                10: make_user({user_id: 10, is_bot: true}),
                11: make_user({user_id: 11}),
            },
            settings_data: {export_consent_changes: {"8": true}},
        });
        const consents = current_consents(state, [
            {user_id: 8, consented: false},
            {user_id: 9, consented: false},
            {user_id: 10, consented: false},
            {user_id: 11, consented: false},
            {user_id: 99, consented: true},
        ]);
        expect(consents).toEqual([
            {user_id: 8, consented: true},
            {user_id: 11, consented: false},
        ]);
        // Someone who joined after the list came.
        expect(current_consents(state, [{user_id: 11, consented: true}])).toEqual([
            {user_id: 11, consented: true},
            {user_id: 8, consented: true},
        ]);
        expect(current_consents(make_app_state(), [])).toEqual([]);
    });

    it("finds users whose accounts the export cannot make usable", () => {
        const state = make_app_state({
            users: {
                1: make_user({user_id: 1, role: 100}),
                2: make_user({user_id: 2, role: 400}),
                3: make_user({user_id: 3, role: 200}),
            },
        });
        const consents = [
            {user_id: 1, consented: false, email_address_visibility: 5},
            {user_id: 2, consented: true, email_address_visibility: 5},
            {user_id: 3, consented: false, email_address_visibility: 1},
        ];
        expect(unusable_users(state, consents, "full_with_consent")).toEqual({
            user_ids: [1],
            admin_ids: [1],
        });
        expect(unusable_users(state, consents, "public")).toEqual({
            user_ids: [1, 2],
            admin_ids: [1],
        });
        expect(unusable_users(state, consents, "full_without_consent")).toEqual({
            user_ids: [],
            admin_ids: [],
        });
    });
});
