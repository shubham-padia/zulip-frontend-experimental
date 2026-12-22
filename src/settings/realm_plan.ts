// The organization's plan, by the server's Realm.PLAN_TYPE values.

import * as z from "zod/mini";

import type {SettingsData} from "./settings_data.ts";
import {read_setting} from "./settings_data.ts";

export const PLAN_TYPE_SELF_HOSTED = 1;
export const PLAN_TYPE_LIMITED = 2;

// Undefined until the server has sent it.
export function realm_plan_type(data: SettingsData): number | undefined {
    return read_setting(data, "realm_plan_type", z.number());
}
