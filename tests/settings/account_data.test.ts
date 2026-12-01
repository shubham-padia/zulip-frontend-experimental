import {describe, expect, it} from "vitest";

import {
    can_change_avatar,
    can_change_email,
    can_change_name,
    can_change_own_role,
    can_change_password,
    can_edit_profile_field,
    email_address_visibility_options,
    email_not_configured,
    format_date_joined,
    is_only_owner,
    parse_user_ids,
    read_custom_profile_fields,
    read_profile_value,
    role_name,
    select_field_choices,
    time_zone_options,
    utc_offset_string,
    zuliprc_content,
} from "../../src/settings/sections/account_data.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state, make_user} from "../fixtures/app_state.ts";

function state_with(role: number, settings_data: Record<string, unknown> = {}): AppState {
    const state = make_app_state({settings_data});
    state.users[state.current_user_id]!.role = role;
    return state;
}

const field = {
    id: 4,
    name: "Favorite editor",
    type: 3,
    hint: "",
    field_data: '{"0":{"text":"Vim","order":"2"},"1":{"text":"Emacs","order":"1"}}',
    order: 2,
    required: false,
    editable_by_user: false,
};

describe("custom profile fields", () => {
    it("reads the fields in their order, and the user's values", () => {
        const data = {
            custom_profile_fields: [field, {...field, id: 1, name: "Phone", order: 1}],
            profile_data: {"4": {value: "1"}, "5": {bad: true}},
        };
        expect(read_custom_profile_fields(data).map((f) => f.name)).toEqual([
            "Phone",
            "Favorite editor",
        ]);
        expect(read_custom_profile_fields({})).toEqual([]);
        expect(read_profile_value(data, 4)).toEqual({value: "1"});
        expect(read_profile_value(data, 5)).toBeUndefined();
        expect(read_profile_value({}, 4)).toBeUndefined();
    });

    it("parses a select field's choices in their order", () => {
        expect(select_field_choices(field)).toEqual([
            {value: "1", text: "Emacs"},
            {value: "0", text: "Vim"},
        ]);
        expect(select_field_choices({...field, field_data: ""})).toEqual([]);
        expect(select_field_choices({...field, field_data: "[1]"})).toEqual([]);
    });

    it("parses a user field's value", () => {
        expect(parse_user_ids("[8, 11]")).toEqual([8, 11]);
        expect(parse_user_ids(undefined)).toEqual([]);
        expect(parse_user_ids("{")).toEqual([]);
        expect(parse_user_ids('["a"]')).toEqual([]);
    });

    it("lets administrators edit fields users may not", () => {
        expect(can_edit_profile_field(state_with(400), field)).toBe(false);
        expect(can_edit_profile_field(state_with(400), {...field, editable_by_user: true})).toBe(
            true,
        );
        expect(can_edit_profile_field(state_with(200), field)).toBe(true);
    });
});

describe("who may change what", () => {
    it("follows the organization's name, avatar and email settings", () => {
        const locked = {
            realm_name_changes_disabled: true,
            server_avatar_changes_disabled: true,
            realm_email_changes_disabled: true,
        };
        expect(can_change_name(state_with(400, locked))).toBe(false);
        expect(can_change_avatar(state_with(400, locked))).toBe(false);
        expect(can_change_email(state_with(400, locked))).toBe(false);
        expect(can_change_name(state_with(400, {server_name_changes_disabled: true}))).toBe(false);
        expect(can_change_avatar(state_with(400, {realm_avatar_changes_disabled: true}))).toBe(
            false,
        );
        for (const state of [state_with(400), state_with(200, locked)]) {
            expect(can_change_name(state)).toBe(true);
            expect(can_change_avatar(state)).toBe(true);
            expect(can_change_email(state)).toBe(true);
        }
    });

    it("offers a password only with email authentication and an email", () => {
        expect(can_change_password(state_with(400, {realm_email_auth_enabled: true}))).toBe(true);
        expect(can_change_password(state_with(400, {realm_email_auth_enabled: false}))).toBe(false);
        const demo_owner = state_with(100, {realm_email_auth_enabled: true, delivery_email: ""});
        expect(email_not_configured(demo_owner)).toBe(true);
        expect(can_change_password(demo_owner)).toBe(false);
        expect(email_not_configured(state_with(100, {delivery_email: "a@b.c"}))).toBe(false);
    });

    it("keeps the only owner from changing their role", () => {
        const owner = state_with(100);
        expect(is_only_owner(owner)).toBe(true);
        expect(can_change_own_role(owner)).toBe(false);
        // Bots and deactivated owners do not count.
        owner.users[20] = make_user({user_id: 20, role: 100, is_bot: true});
        owner.users[21] = make_user({user_id: 21, role: 100, is_active: false});
        expect(is_only_owner(owner)).toBe(true);
        owner.users[22] = make_user({user_id: 22, role: 100});
        expect(is_only_owner(owner)).toBe(false);
        expect(can_change_own_role(owner)).toBe(true);
        expect(is_only_owner(state_with(200))).toBe(false);
        expect(can_change_own_role(state_with(200))).toBe(true);
        expect(can_change_own_role(state_with(400))).toBe(false);
    });
});

describe("display helpers", () => {
    it("lists who may see the email address, as the API numbers them", () => {
        expect(email_address_visibility_options().map((option) => option.value)).toEqual([
            1, 2, 5, 3, 4,
        ]);
    });

    it("names roles", () => {
        expect(role_name(100)).toBe("Owner");
        expect(role_name(600)).toBe("Guest");
        expect(role_name(undefined)).toBe("");
    });

    it("writes UTC offsets as the web app", () => {
        const winter = new Date("2026-01-15T12:00:00Z");
        expect(utc_offset_string("America/St_Johns", winter)).toBe("UTC-03:30");
        expect(utc_offset_string("Asia/Kolkata", winter)).toBe("UTC+05:30");
        expect(utc_offset_string("UTC", winter)).toBe("UTC+00:00");
    });

    it("offers the server's time zones, and the user's own", () => {
        const now = new Date("2026-01-15T12:00:00Z");
        const options = time_zone_options("Asia/Kolkata", now);
        expect(options.find((option) => option.value === "Asia/Kolkata")?.label).toBe(
            "Asia/Kolkata (UTC+05:30)",
        );
        expect(time_zone_options("Asia/Calcutta", now, ["Europe/Paris"])).toEqual([
            {value: "Asia/Calcutta", label: "Asia/Calcutta (UTC+05:30)"},
            {value: "Europe/Paris", label: "Europe/Paris (UTC+01:00)"},
        ]);
        expect(time_zone_options("", now, ["Not/AZone", "UTC"])).toEqual([
            {value: "UTC", label: "UTC (UTC+00:00)"},
        ]);
    });

    it("formats the join date", () => {
        expect(format_date_joined("2026-11-30T15:52+00:00")).toMatch(/2026/);
        expect(format_date_joined(undefined)).toBe("");
        expect(format_date_joined("not a date")).toBe("");
    });

    it("writes a zuliprc file", () => {
        expect(zuliprc_content("a@b.c", "KEY", "http://localhost:9991")).toBe(
            "[api]\nemail=a@b.c\nkey=KEY\nsite=http://localhost:9991\n",
        );
    });
});
