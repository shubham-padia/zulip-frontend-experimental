// The data behind the organization's user and bot lists, as
// zulip/zulip's web/src/settings_users.ts, settings_bots.ts,
// people.ts and user_sort.ts compute it (Apache-2.0).

import * as z from "zod/mini";

import {format_recipient_date} from "../../message_feed/time_format.ts";
import {joined_timestamp, last_active_timestamp} from "../../state/presence.ts";
import type {AppState, User} from "../../state/types.ts";
import type {SettingsData} from "../settings_data.ts";

import {compare_text} from "./table_sort.ts";

// What the settings read of a user that AppState.users does not
// keep, from register's user lists in the settings data.
export type UserDetails = {
    // An account created by an import, which its owner has not
    // claimed yet.
    is_imported_stub: boolean;
    // Custom profile field values, by field id.
    profile_data: Record<string, string>;
};

const raw_user_schema = z.object({
    user_id: z.number(),
    is_imported_stub: z.optional(z.boolean()),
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
                is_imported_stub: parsed.data.is_imported_stub ?? false,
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

// "Today", "Yesterday", "Jul 27", or "Jul 27, 2016" for another year,
// as the web app's timerender.render_now.
export function format_last_active(timestamp: number | undefined, now: Date): string {
    if (timestamp === undefined) {
        return "";
    }
    return format_recipient_date(timestamp, now, false).text;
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
