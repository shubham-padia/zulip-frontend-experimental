// What the server allows in each group setting, as zulip/zulip's
// web/src/group_permission_settings.ts (Apache-2.0).

import type {GroupPermissionSettingConfig} from "../api/register.ts";

import type {Realm} from "./realm.ts";

export type GroupSettingType = "realm" | "stream" | "group";

// Undefined for a setting that is newer than the server.
export function get_group_permission_setting_config(
    // Without "realm_" in front.
    setting_name: string,
    setting_type: GroupSettingType,
    state: {realm: Pick<Realm, "server_supported_permission_settings">},
): GroupPermissionSettingConfig | undefined {
    return state.realm.server_supported_permission_settings[setting_type][setting_name];
}
