// What the invite dialog offers and sends, as zulip/zulip's web/src/
// invite.ts, settings_config.ts and settings_data.ts (Apache-2.0).

import {can_subscribe_others} from "../channels/channel_permissions.ts";
import {can_add_members_to_user_group} from "../groups/group_permissions.ts";
import type {GroupPermissionState} from "../groups/group_permissions.ts";
import {$t} from "../i18n.ts";
import {current_user_role, user_has_permission_for_group_setting} from "../state/permissions.ts";
import type {AppState, ChannelInfo, UserGroup} from "../state/types.ts";
import {get_realm_user_groups} from "../state/user_groups.ts";
import {sorter} from "../typeahead/typeahead.ts";
import {
    ROLE_ADMINISTRATOR,
    ROLE_GUEST,
    ROLE_MEMBER,
    ROLE_MODERATOR,
    ROLE_OWNER,
} from "../user_roles.ts";
import {is_numeric_string, strcmp} from "../util.ts";

type InviteState = GroupPermissionState &
    Pick<AppState, "channels" | "unsubscribed_channels" | "archived_channels">;

export function can_invite_users_by_email(state: GroupPermissionState): boolean {
    return user_has_permission_for_group_setting(
        state.realm.realm_can_invite_users_group,
        "can_invite_users_group",
        "realm",
        state,
    );
}

export function can_create_multiuse_invite(state: GroupPermissionState): boolean {
    return user_has_permission_for_group_setting(
        state.realm.realm_create_multiuse_invite_group,
        "create_multiuse_invite_group",
        "realm",
        state,
    );
}

// Whether the user may invite others, by email or with a reusable
// link.
export function can_invite_users(state: GroupPermissionState): boolean {
    return can_invite_users_by_email(state) || can_create_multiuse_invite(state);
}

// The roles the user may invite as, in the web app's order: guests
// and members for everyone, moderators and administrators for
// administrators, and owners for owners.
export function role_options(state: GroupPermissionState): {code: number; label: string}[] {
    const role = current_user_role(state);
    const options = [
        {code: ROLE_GUEST, label: $t({defaultMessage: "Guests"})},
        {code: ROLE_MEMBER, label: $t({defaultMessage: "Members"})},
    ];
    if (role <= ROLE_ADMINISTRATOR) {
        options.push(
            {code: ROLE_MODERATOR, label: $t({defaultMessage: "Moderators"})},
            {code: ROLE_ADMINISTRATOR, label: $t({defaultMessage: "Administrators"})},
        );
    }
    if (role <= ROLE_OWNER) {
        options.push({code: ROLE_OWNER, label: $t({defaultMessage: "Owners"})});
    }
    return options;
}

// The channels new users may join: those the user may subscribe
// others to, as the web app's get_invite_stream_data.
export function invite_channel_options(state: InviteState): ChannelInfo[] {
    return [...Object.values(state.channels), ...Object.values(state.unsubscribed_channels)]
        .filter((channel) => can_subscribe_others(state, channel))
        .toSorted((a, b) => strcmp(a.name, b.name));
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
    return get_realm_user_groups(state)
        .filter((group) => can_add_members_to_user_group(state, group))
        .toSorted((a, b) => strcmp(a.name, b.name));
}

// Whether guests may see every user, as the web app's
// settings_data.guests_can_access_all_other_users.
export function guests_can_access_all_users(state: GroupPermissionState): boolean {
    const setting = state.realm.realm_can_access_all_users_group;
    return typeof setting === "number" && state.user_groups[setting]?.name === "role:everyone";
}

// How many users guests would see in the channels, as the web app's
// peer_data.get_unique_subscriber_count_for_streams: their
// subscribers who are not bots. undefined while some are loading;
// for a channel whose subscribers failed to load, those known count.
export function guest_visible_user_count(
    state: Pick<AppState, "channel_subscribers" | "users">,
    channel_ids: readonly number[],
): number | undefined {
    const user_ids = new Set<number>();
    for (const channel_id of channel_ids) {
        const subscribers = state.channel_subscribers[channel_id];
        if (subscribers === undefined || subscribers.status === "loading") {
            return undefined;
        }
        for (const [user_id, is_subscribed] of Object.entries(subscribers.subscribed)) {
            const id = Number(user_id);
            if (is_subscribed && state.users[id]?.is_bot !== true) {
                user_ids.add(id);
            }
        }
    }
    return user_ids.size;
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
    if (!is_numeric_string(custom.value.trim())) {
        return undefined;
    }
    const value = Number.parseInt(custom.value, 10);
    return value > 0 ? value * minutes_per_unit[custom.unit] : undefined;
}

// An email to invite: the text as typed, which the server takes, and
// the address in it, with the name, if any, as in "Name <address>".
export type EmailPill = {email: string; address: string; name: string | undefined};

const address_pattern = String.raw`[^\s"(),:;<>@[\\\]]+@[^\s"(),:;<>@[\\\]]+`;
const bare_address = new RegExp(`^${address_pattern}$`);
const named_address = new RegExp(`^(?:"([^"]*)"|([^"<>]*?))\\s*<(${address_pattern})>$`);

// Reads one email, as the web app's email_pill.create_item_from_email
// with parseOneAddress, or undefined for text that is not one.
export function parse_email(text: string): EmailPill | undefined {
    const email = text.trim();
    if (bare_address.test(email)) {
        return {email, address: email, name: undefined};
    }
    const match = named_address.exec(email);
    if (match === null) {
        return undefined;
    }
    const name = (match[1] ?? match[2] ?? "").trim();
    return {email, address: match[3]!, name: name === "" ? undefined : name};
}

// Emails are one on each line or comma-separated. A name in quotes
// may have commas of its own, as in "Doe, John" <john@example.com>.
const email_part = /(?:"[^"\n]*"|[^\n,])+/g;

// Makes pills of the emails in text. Gives the new list of pills, and
// the text that could not become one: what is not an email, or an
// email already there, as the web app keeps it to fix.
export function add_email_pills(
    pills: readonly EmailPill[],
    text: string,
): {pills: EmailPill[]; rest: string} {
    const result = [...pills];
    const rest: string[] = [];
    const parts = text.match(email_part) ?? [];
    for (const part of parts) {
        if (part.trim() === "") {
            continue;
        }
        const pill = parse_email(part);
        if (pill === undefined || result.some((existing) => existing.address === pill.address)) {
            rest.push(part.trim());
        } else {
            result.push(pill);
        }
    }
    return {pills: result, rest: rest.join(", ")};
}
