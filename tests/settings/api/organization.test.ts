import {afterEach, expect, it, vi} from "vitest";

import {
    create_profile_field,
    delete_export,
    delete_profile_field,
    get_export_consents,
    get_exports,
    reorder_profile_fields,
    start_export,
    update_profile_field,
} from "../../../src/settings/api/organization.ts";
import {requests_of, stub_fetch_sequence, success} from "../../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

it("changes the custom profile fields", async () => {
    const fetch_mock = stub_fetch_sequence([success({id: 5}), success(), success(), success()]);
    await create_profile_field(account, {
        name: "Editor",
        field_type: 3,
        field_data: {"0": {text: "vim"}},
    });
    await update_profile_field(account, 5, {required: true});
    await reorder_profile_fields(account, [5, 1]);
    await delete_profile_field(account, 5);
    expect(requests_of(fetch_mock)).toEqual([
        {
            method: "POST",
            path: "/realm/profile_fields",
            params: {name: "Editor", field_type: "3", field_data: '{"0":{"text":"vim"}}'},
        },
        {method: "PATCH", path: "/realm/profile_fields/5", params: {required: "true"}},
        {method: "PATCH", path: "/realm/profile_fields", params: {order: "[5,1]"}},
        {method: "DELETE", path: "/realm/profile_fields/5", params: {}},
    ]);
});

it("exports the organization's data", async () => {
    const realm_export = {
        id: 1,
        acting_user_id: 11,
        export_time: 1_700_000_000,
        export_url: null,
        deleted_timestamp: null,
        failed_timestamp: null,
        pending: true,
        export_type: "public",
    };
    const consent = {user_id: 8, consented: true, email_address_visibility: 1};
    const fetch_mock = stub_fetch_sequence([
        success({exports: [realm_export]}),
        success({export_consents: [consent]}),
        success({id: 2}),
        // An older server names the kinds by number, and sends no id.
        success(),
        success(),
        success(),
    ]);
    expect(await get_exports(account)).toEqual([realm_export]);
    expect(await get_export_consents(account)).toEqual([consent]);
    await start_export(account, "full_with_consent", 449);
    await start_export(account, "full_with_consent", 448);
    await start_export(account, "public", 448);
    await delete_export(account, 1);
    const path = "/export/realm";
    expect(requests_of(fetch_mock)).toEqual([
        {method: "GET", path, params: {}},
        {method: "GET", path: "/export/realm/consents", params: {}},
        {method: "POST", path, params: {export_type: "full_with_consent"}},
        {method: "POST", path, params: {export_type: "2"}},
        {method: "POST", path, params: {export_type: "1"}},
        {method: "DELETE", path: "/export/realm/1", params: {}},
    ]);
});
