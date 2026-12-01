// What the profile and the account & privacy settings show, and who
// may change what in them, as zulip/zulip's web/src/settings_data.ts,
// settings_account.ts, custom_profile_fields_ui.ts and people.ts
// (Apache-2.0). The server checks every change again.

import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import type {AppState} from "../../state/types.ts";
import type {SettingsData} from "../settings_data.ts";
import {read_setting} from "../settings_data.ts";
import {is_organization_admin, is_organization_owner} from "../settings_permissions.ts";

import timezone_data from "./timezones.json";

// The types of custom profile fields, as the API numbers them.
const ROLE_OWNER = 100;

export const PROFILE_FIELD_SHORT_TEXT = 1;
export const PROFILE_FIELD_PARAGRAPH = 2;
export const PROFILE_FIELD_SELECT = 3;
export const PROFILE_FIELD_DATE = 4;
export const PROFILE_FIELD_URL = 5;
export const PROFILE_FIELD_USER = 6;
export const PROFILE_FIELD_EXTERNAL_ACCOUNT = 7;
export const PROFILE_FIELD_PRONOUNS = 8;

const custom_profile_field_schema = z.object({
    id: z.number(),
    name: z.string(),
    type: z.number(),
    hint: z.string(),
    // JSON: a select field's choices, or an external account's
    // subtype; "" for other fields.
    field_data: z.string(),
    order: z.number(),
    // From feature level 244, below the client's minimum.
    required: z.boolean(),
    // From feature level 296, below the client's minimum.
    editable_by_user: z.boolean(),
});
export type CustomProfileField = z.infer<typeof custom_profile_field_schema>;

export function read_custom_profile_fields(data: SettingsData): CustomProfileField[] {
    const fields = read_setting(
        data,
        "custom_profile_fields",
        z.array(custom_profile_field_schema),
    );
    return (fields ?? []).toSorted((a, b) => a.order - b.order);
}

const profile_value_schema = z.object({
    value: z.string(),
    rendered_value: z.optional(z.string()),
});
export type ProfileValue = z.infer<typeof profile_value_schema>;

// The current user's value for a field, or undefined for none.
export function read_profile_value(data: SettingsData, field_id: number): ProfileValue | undefined {
    const profile_data = read_setting(data, "profile_data", z.record(z.string(), z.unknown()));
    const parsed = profile_value_schema.safeParse(profile_data?.[String(field_id)]);
    return parsed.success ? parsed.data : undefined;
}

const choices_schema = z.record(z.string(), z.object({text: z.string(), order: z.string()}));

// A select field's choices, in their order.
export function select_field_choices(field: CustomProfileField): {value: string; text: string}[] {
    let json: unknown;
    try {
        json = JSON.parse(field.field_data);
    } catch {
        return [];
    }
    const parsed = choices_schema.safeParse(json);
    if (!parsed.success) {
        return [];
    }
    return Object.entries(parsed.data)
        .toSorted(([, a], [, b]) => Number(a.order) - Number(b.order))
        .map(([value, choice]) => ({value, text: choice.text}));
}

// A user field's value: a JSON list of user ids.
export function parse_user_ids(value: string | undefined): number[] {
    if (value === undefined) {
        return [];
    }
    let json: unknown;
    try {
        json = JSON.parse(value);
    } catch {
        return [];
    }
    const parsed = z.array(z.number()).safeParse(json);
    return parsed.success ? parsed.data : [];
}

// Whether the current user may edit a field's value.
export function can_edit_profile_field(state: AppState, field: CustomProfileField): boolean {
    return is_organization_admin(state) || field.editable_by_user;
}

function realm_flag(data: SettingsData, key: string): boolean {
    return read_setting(data, key, z.boolean()) ?? false;
}

export function can_change_name(state: AppState): boolean {
    const data = state.settings_data;
    return (
        is_organization_admin(state) ||
        !(
            realm_flag(data, "realm_name_changes_disabled") ||
            realm_flag(data, "server_name_changes_disabled")
        )
    );
}

export function can_change_avatar(state: AppState): boolean {
    const data = state.settings_data;
    return (
        is_organization_admin(state) ||
        !(
            realm_flag(data, "realm_avatar_changes_disabled") ||
            realm_flag(data, "server_avatar_changes_disabled")
        )
    );
}

export function can_change_email(state: AppState): boolean {
    return (
        is_organization_admin(state) ||
        !realm_flag(state.settings_data, "realm_email_changes_disabled")
    );
}

export function delivery_email(state: AppState): string {
    return read_setting(state.settings_data, "delivery_email", z.string()) ?? "";
}

// Only in demo organizations, before the owner set an email.
export function email_not_configured(state: AppState): boolean {
    return is_organization_owner(state) && delivery_email(state) === "";
}

// As the web app: users without an email, or in organizations
// without email and password authentication, have no password here.
export function can_change_password(state: AppState): boolean {
    return (
        !email_not_configured(state) && realm_flag(state.settings_data, "realm_email_auth_enabled")
    );
}

export function is_only_owner(state: AppState): boolean {
    if (!is_organization_owner(state)) {
        return false;
    }
    return Object.values(state.users).every(
        (user) =>
            user.role !== ROLE_OWNER ||
            !user.is_active ||
            user.is_bot ||
            user.user_id === state.current_user_id,
    );
}

export function can_change_own_role(state: AppState): boolean {
    return is_organization_admin(state) && !is_only_owner(state);
}

export function role_options(): {value: number; label: string}[] {
    return [
        {value: 600, label: $t({defaultMessage: "Guest"})},
        {value: 400, label: $t({defaultMessage: "Member"})},
        {value: 300, label: $t({defaultMessage: "Moderator"})},
        {value: 200, label: $t({defaultMessage: "Administrator"})},
        {value: ROLE_OWNER, label: $t({defaultMessage: "Owner"})},
    ];
}

export function role_name(role: number | undefined): string {
    return role_options().find((option) => option.value === role)?.label ?? "";
}

export function email_address_visibility_options(): {value: number; label: string}[] {
    return [
        {value: 1, label: $t({defaultMessage: "Admins, moderators, members and guests"})},
        {value: 2, label: $t({defaultMessage: "Admins, moderators and members"})},
        {value: 5, label: $t({defaultMessage: "Admins and moderators"})},
        {value: 3, label: $t({defaultMessage: "Admins only"})},
        {value: 4, label: $t({defaultMessage: "Nobody"})},
    ];
}

// As the web app's timerender.get_utc_offset_string: "UTC+05:30".
export function utc_offset_string(time_zone: string, time: Date): string {
    const name = new Intl.DateTimeFormat("en-US", {timeZone: time_zone, timeZoneName: "longOffset"})
        .formatToParts(time)
        .find((part) => part.type === "timeZoneName")?.value;
    // "GMT" alone for a zero offset; otherwise such as "GMT-03:30".
    const offset = name === undefined || name === "GMT" ? "+00:00" : name.replace("GMT", "");
    return `UTC${offset}`;
}

// The time zones to offer, with their offsets now, and the user's
// current one if it is an older name of one of them. The list is the
// server's, which the web app generates with
// tools/setup/build_timezone_values: browsers name some zones by
// their older names, such as Asia/Calcutta for Asia/Kolkata.
export function time_zone_options(
    current: string,
    time: Date,
    supported: readonly string[] = timezone_data.timezones,
): {value: string; label: string}[] {
    const names =
        supported.includes(current) || current === "" ? supported : [current, ...supported];
    const options: {value: string; label: string}[] = [];
    for (const name of names) {
        try {
            options.push({value: name, label: `${name} (${utc_offset_string(name, time)})`});
        } catch {
            // A name this browser does not know.
        }
    }
    return options;
}

// As the web app's "dayofyear_year" format: "Nov 30, 2026".
export function format_date_joined(date_joined: string | undefined): string {
    if (date_joined === undefined) {
        return "";
    }
    const date = new Date(date_joined);
    if (Number.isNaN(date.getTime())) {
        return "";
    }
    return new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
    }).format(date);
}

// The contents of a zuliprc file for the API, as the web app's
// bot_helper.generate_zuliprc_content.
export function zuliprc_content(email: string, api_key: string, realm_url: string): string {
    return `[api]\nemail=${email}\nkey=${api_key}\nsite=${realm_url}\n`;
}
