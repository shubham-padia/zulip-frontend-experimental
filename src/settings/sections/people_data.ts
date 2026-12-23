// The data behind the organization's user and bot lists, as
// zulip/zulip's web/src/settings_users.ts, settings_bots.ts,
// people.ts and user_sort.ts compute it (Apache-2.0).

import * as z from "zod/mini";

import {joined_timestamp, last_active_timestamp} from "../../state/presence.ts";
import type {AppState, User} from "../../state/types.ts";
import type {SettingsData} from "../settings_data.ts";

import {compare_text} from "./table_sort.ts";

// What the settings read of a user that AppState.users does not
// keep, from register's user lists in the settings data.
export type UserDetails = {
    // Custom profile field values, by field id.
    profile_data: Record<string, string>;
};

const raw_user_schema = z.object({
    user_id: z.number(),
    profile_data: z.optional(z.record(z.string(), z.object({value: z.string()}))),
});

export function read_user_details(data: SettingsData): Map<number, UserDetails> {
    const details = new Map<number, UserDetails>();
    for (const key of ["realm_users", "realm_non_active_users"]) {
        const users = data[key];
        if (!Array.isArray(users)) {
            continue;
        }
        for (const user of users) {
            const parsed = raw_user_schema.safeParse(user);
            if (!parsed.success) {
                continue;
            }
            details.set(parsed.data.user_id, {
                profile_data: Object.fromEntries(
                    Object.entries(parsed.data.profile_data ?? {}).map(([id, datum]) => [
                        id,
                        datum.value,
                    ]),
                ),
            });
        }
    }
    return details;
}

// How many active users have a value in the custom profile field, or
// one of the given values.
export function count_users_with_field(
    state: Pick<AppState, "settings_data" | "users">,
    field_id: number,
    values?: ReadonlySet<string>,
): number {
    let count = 0;
    for (const [user_id, details] of read_user_details(state.settings_data)) {
        const value = details.profile_data[String(field_id)];
        if (
            value !== undefined &&
            values?.has(value) !== false &&
            state.users[user_id]?.is_active === true
        ) {
            count += 1;
        }
    }
    return count;
}

// When the user was last active, in seconds since the epoch. Someone
// without presence data counts from when they joined, once it is sure
// that they were not just last active long ago.
export function last_active_or_joined_timestamp(
    state: Pick<AppState, "has_all_presences" | "presences" | "realm" | "users">,
    user_id: number,
): number | undefined {
    return (
        last_active_timestamp(state, user_id) ??
        (state.has_all_presences ? joined_timestamp(state.users[user_id]) : undefined)
    );
}

// Whether the user matches a filter's text, in their name or their
// email where the current user may see it.
export function user_matches_text(user: User, text: string): boolean {
    const query = text.trim().toLowerCase();
    return (
        user.full_name.toLowerCase().includes(query) ||
        (user.delivery_email ?? "").toLowerCase().includes(query)
    );
}

// Hidden emails sort last; users without one sort by name.
export function compare_emails(a: User, b: User): number {
    if (a.delivery_email === null && b.delivery_email === null) {
        return compare_text(a.full_name, b.full_name);
    }
    if (a.delivery_email === null) {
        return 1;
    }
    if (b.delivery_email === null) {
        return -1;
    }
    return compare_text(a.delivery_email, b.delivery_email);
}
