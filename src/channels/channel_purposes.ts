// What a new channel is for, which chooses its settings: who can access
// it, who may post and who may resolve topics. Each of them can still
// be changed one by one.

import type {AppState, GroupSettingValue} from "../state/types.ts";
import {get_user_group_from_name} from "../state/user_groups.ts";

import type {ChannelPrivacy} from "./channel_permissions.ts";
import type {ChannelGroupSettingName} from "./channel_settings_data.ts";

export type ChannelPurpose =
    "team" | "announcements" | "questions" | "private_channel" | "web_public_channel";

const purposes: readonly ChannelPurpose[] = [
    "team",
    "announcements",
    "questions",
    "private_channel",
    "web_public_channel",
];

export function purpose_privacy(purpose: ChannelPurpose): ChannelPrivacy {
    switch (purpose) {
        case "private_channel":
            return "private";
        case "web_public_channel":
            return "web_public";
        case "team":
        case "announcements":
        case "questions":
            break;
    }
    return "public";
}

// Those that take no more than the user may create.
export function available_purposes(privacies: readonly ChannelPrivacy[]): ChannelPurpose[] {
    return purposes.filter((purpose) => privacies.includes(purpose_privacy(purpose)));
}

// Announcements and questions may also be private or web-public. The
// other purposes are about who can access the channel, so they follow
// it.
export function purpose_with_privacy(
    chosen: ChannelPurpose | undefined,
    privacy: ChannelPrivacy | undefined,
): ChannelPurpose {
    if (chosen === "announcements" || chosen === "questions") {
        return chosen;
    }
    switch (privacy) {
        case "private":
            return "private_channel";
        case "web_public":
            return "web_public_channel";
        case "public":
        case undefined:
            break;
    }
    return "team";
}

// The settings for a purpose: the server's defaults, except for what the
// purpose is about.
export function purpose_group_settings(
    purpose: ChannelPurpose,
    // At the server's defaults, for those that the user may set.
    defaults: Readonly<Record<string, GroupSettingValue>>,
    state: Pick<AppState, "user_groups">,
): Record<string, GroupSettingValue> {
    const settings: Record<string, GroupSettingValue> = {};
    const names: ChannelGroupSettingName[] = ["can_send_message_group", "can_resolve_topics_group"];
    for (const name of names) {
        const default_value = defaults[name];
        if (default_value !== undefined) {
            settings[name] = default_value;
        }
    }
    const change = (name: ChannelGroupSettingName, role: string): void => {
        const group = get_user_group_from_name(role, state);
        if (settings[name] !== undefined && group !== undefined) {
            settings[name] = group.id;
        }
    };
    if (purpose === "announcements") {
        change("can_send_message_group", "role:moderators");
    } else if (purpose === "questions") {
        change("can_resolve_topics_group", "role:everyone");
    }
    return settings;
}
