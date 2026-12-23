// Who may add custom emoji, and deactivate them.

import {group_setting_value_schema} from "../../api/register.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import type {AppState, RealmEmoji} from "../../state/types.ts";
import {is_user_in_setting_group} from "../../state/user_groups.ts";
import {ROLE_GUEST} from "../../user_roles.ts";
import {read_setting} from "../settings_data.ts";

// As the web app's settings_data.user_can_add_custom_emoji: guests
// never may, whatever the setting says.
export function can_add_custom_emoji(state: AppState): boolean {
    const user = state.users[state.current_user_id];
    if (user === undefined || user.role === ROLE_GUEST) {
        return false;
    }
    const setting = read_setting(
        state.settings_data,
        "realm_can_add_custom_emoji_group",
        group_setting_value_schema,
    );
    return setting !== undefined && is_user_in_setting_group(setting, user.user_id, state);
}

// As the web app's can_delete_emoji.
export function can_deactivate_custom_emoji(state: AppState, emoji: RealmEmoji): boolean {
    return is_organization_admin(state) || emoji.author_id === state.current_user_id;
}
