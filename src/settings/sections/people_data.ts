// The data behind the organization's user and bot lists, as
// zulip/zulip's web/src/settings_users.ts, settings_bots.ts,
// people.ts and user_sort.ts compute it (Apache-2.0).

import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import {format_recipient_date} from "../../message_feed/time_format.ts";
import type {AppState, User} from "../../state/types.ts";
import type {SettingsData} from "../settings_data.ts";

export const ROLE_OWNER = 100;
export const ROLE_ADMINISTRATOR = 200;
export const ROLE_MODERATOR = 300;
export const ROLE_MEMBER = 400;
export const ROLE_GUEST = 600;

// Highest role first, as the web app's role menus.
export const role_values = [
    ROLE_OWNER,
    ROLE_ADMINISTRATOR,
    ROLE_MODERATOR,
    ROLE_MEMBER,
    ROLE_GUEST,
] as const;

export function role_name(role: number): string {
    switch (role) {
        case ROLE_OWNER:
            return $t({defaultMessage: "Owner"});
        case ROLE_ADMINISTRATOR:
            return $t({defaultMessage: "Administrator"});
        case ROLE_MODERATOR:
            return $t({defaultMessage: "Moderator"});
        case ROLE_GUEST:
            return $t({defaultMessage: "Guest"});
        default:
            return $t({defaultMessage: "Member"});
    }
}

export const GENERIC_BOT = 1;
export const INCOMING_WEBHOOK_BOT = 2;
export const OUTGOING_WEBHOOK_BOT = 3;
export const EMBEDDED_BOT = 4;

export function bot_type_name(bot_type: number | null): string {
    switch (bot_type) {
        case INCOMING_WEBHOOK_BOT:
            return $t({defaultMessage: "Incoming webhook"});
        case OUTGOING_WEBHOOK_BOT:
            return $t({defaultMessage: "Outgoing webhook"});
        case EMBEDDED_BOT:
            return $t({defaultMessage: "Embedded bot"});
        default:
            return $t({defaultMessage: "Generic bot"});
    }
}

// What the settings read of a user that AppState.users does not
// keep, from register's user lists in the settings data.
export type UserDetails = {
    // An ISO 8601 date.
    date_joined: string | undefined;
    // An account created by an import, which its owner has not
    // claimed yet.
    is_imported_stub: boolean;
    // Custom profile field values, by field id.
    profile_data: Record<string, string>;
};

const raw_user_schema = z.object({
    user_id: z.number(),
    date_joined: z.optional(z.string()),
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
                date_joined: parsed.data.date_joined,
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

// System bots, such as Notification Bot, which nobody may manage.
export function read_system_bot_ids(data: SettingsData): Set<number> {
    const bots = z.array(z.object({user_id: z.number()})).safeParse(data["cross_realm_bots"]);
    return new Set(bots.success ? bots.data.map((bot) => bot.user_id) : []);
}

// When the user was last active, in seconds since the epoch: from
// their presence, or else when they joined.
export function last_active_timestamp(
    state: AppState,
    user_id: number,
    details: UserDetails | undefined,
): number | undefined {
    const presence = state.presences[user_id];
    const last_active = Math.max(presence?.active_timestamp ?? 0, presence?.idle_timestamp ?? 0);
    if (last_active > 0) {
        return last_active;
    }
    if (details?.date_joined === undefined) {
        return undefined;
    }
    const joined = Date.parse(details.date_joined);
    return Number.isNaN(joined) ? undefined : joined / 1000;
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

export function compare_strings(a: string, b: string): number {
    return a.localeCompare(b);
}

// Hidden emails sort last; users without one sort by name.
export function compare_emails(a: User, b: User): number {
    if (a.delivery_email === null && b.delivery_email === null) {
        return compare_strings(a.full_name.toLowerCase(), b.full_name.toLowerCase());
    }
    if (a.delivery_email === null) {
        return 1;
    }
    if (b.delivery_email === null) {
        return -1;
    }
    return compare_strings(a.delivery_email.toLowerCase(), b.delivery_email.toLowerCase());
}

// Whether the current user is an owner, and the only active human
// owner, who may not leave the organization without an owner.
export function is_only_owner(state: AppState, user_id: number): boolean {
    const user = state.users[user_id];
    if (user?.role !== ROLE_OWNER) {
        return false;
    }
    return Object.values(state.users).every(
        (other) =>
            !(
                other.user_id !== user_id &&
                other.is_active &&
                !other.is_bot &&
                other.role === ROLE_OWNER
            ),
    );
}

export type SortDirection = "ascending" | "descending";

export type SortState<K extends string> = {key: K; direction: SortDirection};

// Clicking the sorted column reverses it; another column sorts
// ascending, as the web app's list_widget.ts.
export function next_sort<K extends string>(current: SortState<K>, key: K): SortState<K> {
    if (current.key === key) {
        return {key, direction: current.direction === "ascending" ? "descending" : "ascending"};
    }
    return {key, direction: "ascending"};
}

export function sorted_by<T>(
    items: readonly T[],
    compare: (a: T, b: T) => number,
    direction: SortDirection,
): T[] {
    const sorted = items.toSorted(compare);
    return direction === "ascending" ? sorted : sorted.toReversed();
}
