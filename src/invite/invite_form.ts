// What the invite dialog offers and sends, as zulip/zulip's web/src/
// invite.ts, settings_config.ts and settings_data.ts (Apache-2.0).

import {can_subscribe_others} from "../channels/channel_permissions.ts";
import {can_add_members_to_user_group, has_group_permission} from "../groups/group_permissions.ts";
import type {GroupPermissionState} from "../groups/group_permissions.ts";
import {$t} from "../i18n.ts";
import type {AppState, ChannelInfo, UserGroup} from "../state/types.ts";
import {sorter} from "../typeahead/typeahead.ts";

type InviteState = GroupPermissionState & Pick<AppState, "channels" | "unsubscribed_channels">;

// The roles, by the codes the API takes.
export const role_codes = {owner: 100, admin: 200, moderator: 300, member: 400, guest: 600};

export function can_invite_users_by_email(state: GroupPermissionState): boolean {
    return has_group_permission(state, state.realm.realm_can_invite_users_group, false);
}

export function can_create_multiuse_invite(state: GroupPermissionState): boolean {
    return has_group_permission(state, state.realm.realm_create_multiuse_invite_group, false);
}

// Whether the gear menu offers to invite users.
export function can_invite_users(state: GroupPermissionState): boolean {
    return can_invite_users_by_email(state) || can_create_multiuse_invite(state);
}

function current_role(state: GroupPermissionState): number {
    return state.users[state.current_user_id]?.role ?? role_codes.member;
}

export function is_current_user_admin(state: GroupPermissionState): boolean {
    return current_role(state) <= role_codes.admin;
}

// The roles the user may invite as, in the web app's order: guests
// and members for everyone, moderators and administrators for
// administrators, and owners for owners.
export function role_options(state: GroupPermissionState): {code: number; label: string}[] {
    const role = current_role(state);
    const options = [
        {code: role_codes.guest, label: $t({defaultMessage: "Guests"})},
        {code: role_codes.member, label: $t({defaultMessage: "Members"})},
    ];
    if (role <= role_codes.admin) {
        options.push(
            {code: role_codes.moderator, label: $t({defaultMessage: "Moderators"})},
            {code: role_codes.admin, label: $t({defaultMessage: "Administrators"})},
        );
    }
    if (role <= role_codes.owner) {
        options.push({code: role_codes.owner, label: $t({defaultMessage: "Owners"})});
    }
    return options;
}

// The channels new users may join: those the user may subscribe
// others to, as the web app's get_invite_stream_data.
export function invite_channel_options(state: InviteState): ChannelInfo[] {
    return [...Object.values(state.channels), ...Object.values(state.unsubscribed_channels)]
        .filter((channel) => can_subscribe_others(state, channel))
        .toSorted((a, b) => a.name.localeCompare(b.name));
}

// The channels to suggest for what is typed in the channel pills,
// as the web app's invite stream typeahead: those whose name holds
// it, with a leading # left out, best matches first.
export function invite_channel_suggestions(
    state: InviteState,
    query: string,
    chosen_ids: readonly number[],
): ChannelInfo[] {
    let text = query.trim().toLowerCase();
    if (text.startsWith("#")) {
        text = text.slice(1);
    }
    const matches = invite_channel_options(state).filter(
        (channel) =>
            !chosen_ids.includes(channel.stream_id) && channel.name.toLowerCase().includes(text),
    );
    return sorter(text, matches, (channel) => channel.name);
}

// The groups new users may join: those the user may add members to.
export function invite_group_options(state: InviteState): UserGroup[] {
    return Object.values(state.user_groups)
        .filter(
            (group) =>
                !group.is_system_group &&
                !group.deactivated &&
                can_add_members_to_user_group(state, group),
        )
        .toSorted((a, b) => a.name.localeCompare(b.name));
}

export type ExpiryChoice = "1440" | "4320" | "14400" | "43200" | "never" | "custom";
export type CustomTimeUnit = "minutes" | "hours" | "days" | "weeks";

export function expiry_options(): {value: ExpiryChoice; label: string}[] {
    return [
        {value: "1440", label: $t({defaultMessage: "1 day"})},
        {value: "4320", label: $t({defaultMessage: "3 days"})},
        {value: "14400", label: $t({defaultMessage: "10 days"})},
        {value: "43200", label: $t({defaultMessage: "30 days"})},
        {value: "never", label: $t({defaultMessage: "Never expires"})},
        {value: "custom", label: $t({defaultMessage: "Custom"})},
    ];
}

export function custom_unit_options(): {value: CustomTimeUnit; label: string}[] {
    return [
        {value: "minutes", label: $t({defaultMessage: "minutes"})},
        {value: "hours", label: $t({defaultMessage: "hours"})},
        {value: "days", label: $t({defaultMessage: "days"})},
        {value: "weeks", label: $t({defaultMessage: "weeks"})},
    ];
}

const minutes_per_unit: Record<CustomTimeUnit, number> = {
    minutes: 1,
    hours: 60,
    days: 24 * 60,
    weeks: 7 * 24 * 60,
};

// Minutes until the invitation expires, null for never, or undefined
// for a custom time that is not a positive whole number.
export function expiry_minutes(
    choice: ExpiryChoice,
    custom: {value: string; unit: CustomTimeUnit},
): number | null | undefined {
    if (choice === "never") {
        return null;
    }
    if (choice !== "custom") {
        return Number(choice);
    }
    if (!/^\d+$/.test(custom.value.trim())) {
        return undefined;
    }
    const value = Number.parseInt(custom.value, 10);
    return value > 0 ? value * minutes_per_unit[custom.unit] : undefined;
}

// The emails in the field, one on each line or comma-separated, as
// the web app's email pills take them.
export function parse_emails(text: string): string[] {
    return [
        ...new Set(
            text
                .split(/[\n,]/)
                .map((email) => email.trim())
                .filter((email) => email !== ""),
        ),
    ];
}
