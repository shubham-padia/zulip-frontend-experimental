// The organization's plan, by the server's Realm.PLAN_TYPE values.

import * as z from "zod/mini";

import {group_setting_value_schema} from "../api/register.ts";
import {has_group_permission} from "../state/permissions.ts";
import type {AppState} from "../state/types.ts";

import type {SettingsData} from "./settings_data.ts";
import {read_setting} from "./settings_data.ts";

export const PLAN_TYPE_SELF_HOSTED = 1;
export const PLAN_TYPE_LIMITED = 2;

// Undefined until the server has sent it.
export function realm_plan_type(data: SettingsData): number | undefined {
    return read_setting(data, "realm_plan_type", z.number());
}

// Who may upgrade the organization, ask for sponsorship and see its
// bills, as the web app's user_has_billing_access.
export function has_billing_access(state: AppState): boolean {
    const group = read_setting(
        state.settings_data,
        "realm_can_manage_billing_group",
        group_setting_value_schema,
    );
    return group !== undefined && has_group_permission(state, group);
}
