// Who sees each section in the settings' navigation, and why the
// lock beside one shows, as zulip/zulip's settings_overlay.hbs with
// settings.ts and settings_bots.ts (Apache-2.0).

import {$t} from "../i18n.ts";
import {can_invite_users} from "../invite/invite_form.ts";
import {
    is_current_user_guest,
    is_organization_admin,
    is_organization_owner,
} from "../state/permissions.ts";
import {plain_users} from "../state/plain_state.ts";
import type {AppState} from "../state/types.ts";

import {get_allowed_bot_types} from "./sections/bots_data.ts";
import {user_can_add_custom_emoji} from "./sections/emoji_permissions.ts";
import type {SettingsSection} from "./settings_sections.ts";

export function can_see_section(state: AppState, section: SettingsSection): boolean {
    if (section.key === "uploaded-files" && state.realm.max_file_upload_size_mib === 0) {
        return false;
    }
    switch (section.visible_to) {
        case "administrators":
            return is_organization_admin(state);
        case "all_but_guests":
            return !is_current_user_guest(state);
        default:
            return true;
    }
}

// Why the user cannot change anything in the section, or undefined if
// they can.
export function section_lock_reason(state: AppState, section: SettingsSection): string | undefined {
    if (section.key === "bots") {
        const can_use_bots =
            is_organization_admin(state) ||
            get_allowed_bot_types(state).length > 0 ||
            Object.values(plain_users(state)).some(
                (user) => user.is_bot && user.bot_owner_id === state.current_user_id,
            );
        return can_use_bots
            ? undefined
            : $t({defaultMessage: "You do not have permission to create or manage bots."});
    }
    if (section.tab === "settings") {
        return undefined;
    }
    switch (section.key) {
        case "auth-methods":
            return is_organization_owner(state)
                ? undefined
                : $t({defaultMessage: "Only organization owners can edit these settings."});
        case "emoji-settings":
            return user_can_add_custom_emoji(state)
                ? undefined
                : $t({defaultMessage: "You do not have permission to add custom emoji."});
        case "users":
            if (can_invite_users(state)) {
                return undefined;
            }
            break;
    }
    return is_organization_admin(state)
        ? undefined
        : $t({defaultMessage: "Only organization administrators can edit these settings."});
}
