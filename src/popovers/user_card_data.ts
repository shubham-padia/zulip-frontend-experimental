// What the user card shows about a user, as zulip/zulip's
// user_card_popover.ts, buddy_data.user_last_seen_time_status,
// people.get_user_time and user_profile.ts (Apache-2.0) work it out.

import * as z from "zod/mini";

import {get_mention_syntax} from "../compose/compose_typeahead.ts";
import {calendar_days_between} from "../dates.ts";
import {$t, intl} from "../i18n.ts";
import {last_active_timestamp, presence_status} from "../state/presence.ts";
import type {AppState, CustomProfileField, User} from "../state/types.ts";
import {is_user_in_setting_group} from "../state/user_groups.ts";
import {ROLE_MEMBER, role_name} from "../user_roles.ts";
import {parse_json} from "../util.ts";

const MINUTE_SECONDS = 60;
// As timerender.last_seen_status_from_date.
function last_seen_from_date(last_active: Date, now: Date): string {
    const minutes = Math.floor((now.getTime() - last_active.getTime()) / 1000 / MINUTE_SECONDS);
    if (minutes < 60) {
        return $t({defaultMessage: "Active {minutes} minutes ago"}, {minutes});
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
        if (hours === 1) {
            return $t({defaultMessage: "Active an hour ago"});
        }
        return $t({defaultMessage: "Active {hours} hours ago"}, {hours});
    }
    const days_old = calendar_days_between(last_active, now);
    if (days_old === 1) {
        return $t({defaultMessage: "Active yesterday"});
    }
    if (days_old < 90) {
        return $t({defaultMessage: "Active {days_old} days ago"}, {days_old});
    }
    const same_year = last_active.getFullYear() === now.getFullYear();
    const last_active_date = intl.formatDate(last_active, {
        month: "short",
        day: "numeric",
        ...(!same_year && {year: "numeric"}),
    });
    return $t({defaultMessage: "Active {last_active_date}"}, {last_active_date});
}

// As buddy_data.user_last_seen_time_status.
export function last_seen_status(
    state: Pick<AppState, "presences" | "realm" | "current_user_id" | "user_settings" | "users">,
    user_id: number,
    now: Date,
): string {
    const status = presence_status(state, user_id);
    if (status === "active") {
        return $t({defaultMessage: "Active now"});
    }
    if (status === "idle") {
        return $t({defaultMessage: "Idle"});
    }
    if (state.users[user_id]?.is_imported_stub === true) {
        return $t({defaultMessage: "Imported account not activated"});
    }
    const last_active = last_active_timestamp(state, user_id);
    if (last_active === undefined) {
        return $t({defaultMessage: "Not active in the last year"});
    }
    return last_seen_from_date(new Date(last_active * 1000), now);
}

// As user_card_popover.fetch_presence_for_popover: whether the card
// asks the server for the user's presence, because the client knows
// of no activity of theirs. The presence the client has covers only
// the last year.
export function needs_presence_fetch(
    state: Pick<
        AppState,
        "presences" | "realm" | "current_user_id" | "user_settings" | "users" | "is_spectator"
    >,
    user: Pick<User, "user_id" | "is_active" | "is_bot" | "is_imported_stub">,
): boolean {
    return (
        !state.is_spectator &&
        user.is_active &&
        !user.is_bot &&
        !user.is_imported_stub &&
        presence_status(state, user.user_id) === "offline" &&
        last_active_timestamp(state, user.user_id) === undefined
    );
}

// The role line of the card, as user_card_popover.hbs: a bot's role
// shows only when it is not a member's.
export function user_card_role_text(user: Pick<User, "is_bot" | "is_system_bot" | "role">): string {
    if (!user.is_bot) {
        return role_name(user.role);
    }
    if (user.is_system_bot) {
        return $t({defaultMessage: "System bot"});
    }
    if (user.role === ROLE_MEMBER) {
        return $t({defaultMessage: "Bot"});
    }
    return $t({defaultMessage: "Bot ({role})"}, {role: role_name(user.role).toLocaleLowerCase()});
}

// As people.get_user_time: the time in the user's time zone, or
// undefined when it is unknown.
export function user_local_time(
    user: Pick<User, "timezone">,
    now: Date,
    twenty_four_hour_time: boolean,
): string | undefined {
    if (user.timezone === "") {
        return undefined;
    }
    try {
        return new Intl.DateTimeFormat(intl.locale, {
            hour: "numeric",
            minute: "2-digit",
            hour12: !twenty_four_hour_time,
            timeZone: user.timezone,
        }).format(now);
    } catch {
        // An unknown time zone name.
        return undefined;
    }
}

// The syntax that mentions the user, with their id when another user
// has the same name; a silent mention for a deactivated user.
export function user_mention_syntax(state: Pick<AppState, "users">, user: User): string {
    let same_name_count = 0;
    for (const other of Object.values(state.users)) {
        if (other.full_name === user.full_name) {
            same_name_count += 1;
        }
    }
    return get_mention_syntax(user.full_name, user.user_id, !user.is_active, same_name_count > 1);
}

export const profile_field_types = {
    short_text: 1,
    long_text: 2,
    select: 3,
    date: 4,
    url: 5,
    user: 6,
    external_account: 7,
    pronouns: 8,
};

export type ProfileFieldValue = {
    field_id: number;
    name: string;
    type: number;
    // The value as text.
    text: string;
    // For a link or an external account, the URL to open.
    url: string | undefined;
    // For an external account, the site, such as "github".
    site: string | undefined;
    // For a text field, the server's HTML of its Markdown.
    rendered_value: string | undefined;
    // For a users field, the users.
    user_ids: number[] | undefined;
    display_in_profile_summary: boolean;
};

const select_options_schema = z.record(z.string(), z.object({text: z.string()}));
const user_ids_schema = z.array(z.number());
const external_account_schema = z.object({
    subtype: z.string(),
    url_pattern: z.optional(z.string()),
});

function parse_user_ids(value: string): number[] | undefined {
    const user_ids = user_ids_schema.safeParse(parse_json(value));
    return user_ids.success ? user_ids.data : undefined;
}

function field_text(
    field: CustomProfileField,
    value: string,
    state: Pick<AppState, "users">,
): string {
    switch (field.type) {
        case profile_field_types.select: {
            const options = select_options_schema.safeParse(parse_json(field.field_data));
            return options.success ? (options.data[value]?.text ?? value) : value;
        }
        case profile_field_types.date: {
            const date = new Date(`${value}T00:00:00Z`);
            return Number.isNaN(date.getTime())
                ? value
                : intl.formatDate(date, {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                      timeZone: "UTC",
                  });
        }
        case profile_field_types.user: {
            const user_ids = parse_user_ids(value);
            if (user_ids === undefined) {
                return value;
            }
            return intl.formatList(
                user_ids.map((user_id) => state.users[user_id]?.full_name ?? String(user_id)),
                {type: "conjunction"},
            );
        }
        default:
            return value;
    }
}

function external_account_site(field: CustomProfileField): string | undefined {
    if (field.type !== profile_field_types.external_account) {
        return undefined;
    }
    const field_data = external_account_schema.safeParse(parse_json(field.field_data));
    return field_data.success ? field_data.data.subtype : undefined;
}

// As settings_profile_fields.get_external_account_link: the site's
// URL for the account, from the field's own pattern or the site's.
function external_account_url(
    field: CustomProfileField,
    value: string,
    state: Pick<AppState, "realm">,
): string | undefined {
    const field_data = external_account_schema.safeParse(parse_json(field.field_data));
    if (!field_data.success) {
        return undefined;
    }
    const {subtype, url_pattern} = field_data.data;
    const pattern =
        subtype === "custom" ? url_pattern : state.realm.realm_default_external_accounts[subtype];
    if (pattern === undefined || pattern === "") {
        return undefined;
    }
    const url = pattern.replace("%(username)s", () => value);
    return /^https?:\/\//i.test(url) ? url : undefined;
}

function field_url(
    field: CustomProfileField,
    value: string,
    state: Pick<AppState, "realm">,
): string | undefined {
    if (field.type === profile_field_types.url) {
        return /^https?:\/\//i.test(value) ? value : undefined;
    }
    if (field.type === profile_field_types.external_account) {
        return external_account_url(field, value, state);
    }
    return undefined;
}

// The user's values of the organization's custom profile fields, in
// the fields' order, as user_profile.get_custom_profile_field_data
// works them out. Fields without a value are left out.
export function profile_field_values(
    state: Pick<AppState, "custom_profile_fields" | "users" | "realm">,
    user: User,
): ProfileFieldValue[] {
    const values: ProfileFieldValue[] = [];
    for (const field of state.custom_profile_fields) {
        const data = user.profile_data[field.id];
        if (data === undefined || data.value === "") {
            continue;
        }
        const is_text =
            field.type === profile_field_types.short_text ||
            field.type === profile_field_types.long_text;
        values.push({
            field_id: field.id,
            name: field.name,
            type: field.type,
            text: field_text(field, data.value, state),
            url: field_url(field, data.value, state),
            site: external_account_site(field),
            rendered_value: is_text ? (data.rendered_value ?? undefined) : undefined,
            user_ids:
                field.type === profile_field_types.user ? parse_user_ids(data.value) : undefined,
            display_in_profile_summary: field.display_in_profile_summary,
        });
    }
    return values;
}

// The values of the fields that the organization shows in profile
// summaries, which the user card shows. Long text fields are left to
// the full profile.
export function profile_summary_fields(
    state: Pick<AppState, "custom_profile_fields" | "users" | "realm">,
    user: User,
): ProfileFieldValue[] {
    return profile_field_values(state, user).filter(
        (field) => field.display_in_profile_summary && field.type !== profile_field_types.long_text,
    );
}

// The long text fields with values, which the card names as links
// to the full profile, after the other fields.
export function profile_long_text_fields(
    state: Pick<AppState, "custom_profile_fields" | "users" | "realm">,
    user: User,
): ProfileFieldValue[] {
    return profile_field_values(state, user).filter(
        (field) => field.display_in_profile_summary && field.type === profile_field_types.long_text,
    );
}

// As people.user_can_direct_message, for a conversation with the
// user alone: the organization's permission must allow the current
// user or the user, unless the user is a bot.
export function can_direct_message(
    state: Pick<AppState, "realm" | "current_user_id" | "user_groups">,
    user: User,
): boolean {
    const group = state.realm.realm_direct_message_permission_group;
    return (
        user.is_bot ||
        user.user_id === state.current_user_id ||
        is_user_in_setting_group(group, state.current_user_id, state) ||
        is_user_in_setting_group(group, user.user_id, state)
    );
}

// A color of the user's own, as a hue: the golden angle keeps those of
// users who joined one after the other apart.
export function user_hue(user_id: number): number {
    return Math.round((user_id * 137.508) % 360);
}
