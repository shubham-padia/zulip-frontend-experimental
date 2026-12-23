// The organization's plan, by the server's Realm.PLAN_TYPE values.

import * as z from "zod/mini";

import {group_setting_value_schema} from "../api/register.ts";
import {user_has_permission_for_group_setting} from "../state/permissions.ts";
import type {AppState} from "../state/types.ts";

import type {SettingsData} from "./settings_data.ts";
import {read_setting} from "./settings_data.ts";

export const PLAN_TYPE_SELF_HOSTED = 1;
export const PLAN_TYPE_LIMITED = 2;
export const PLAN_TYPE_STANDARD = 3;
export const PLAN_TYPE_STANDARD_FREE = 4;
export const PLAN_TYPE_PLUS = 10;

// The server's Realm.ORG_TYPES that the plans treat differently.
const ORG_TYPE_BUSINESS = 10;
const ORG_TYPES_EDUCATION = new Set([30, 35]);

const realm_billing_schema = z.object({has_pending_sponsorship_request: z.boolean()});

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
    return (
        group !== undefined &&
        user_has_permission_for_group_setting(group, "can_manage_billing_group", "realm", state)
    );
}

// Whether some features need a better plan.
export function is_plan_limited(state: AppState): boolean {
    return read_setting(state.settings_data, "zulip_plan_is_not_limited", z.boolean()) === false;
}

export function is_on_paid_plan(state: AppState): boolean {
    const plan_type = realm_plan_type(state.settings_data);
    return plan_type === PLAN_TYPE_STANDARD || plan_type === PLAN_TYPE_PLUS;
}

export function realm_org_type(data: SettingsData): number | undefined {
    return read_setting(data, "realm_org_type", z.number());
}

export function is_business_organization(state: AppState): boolean {
    return realm_org_type(state.settings_data) === ORG_TYPE_BUSINESS;
}

export type PlanOffer = "sponsorship_pending" | "upgrade" | "education_pricing" | "sponsorship";

// What the gear menu offers an organization on Zulip Cloud, as the
// web app's navbar_gear_menu_popover.hbs. A demo organization has to
// be made permanent first.
export function plan_offers(state: AppState): PlanOffer[] {
    const plan_type = realm_plan_type(state.settings_data);
    if (
        plan_type === undefined ||
        plan_type === PLAN_TYPE_SELF_HOSTED ||
        plan_type === PLAN_TYPE_STANDARD_FREE ||
        !has_billing_access(state)
    ) {
        return [];
    }
    const billing = read_setting(state.settings_data, "realm_billing", realm_billing_schema);
    if (billing?.has_pending_sponsorship_request === true) {
        return ["sponsorship_pending"];
    }
    if (state.realm.demo_organization_scheduled_deletion_date !== undefined) {
        return [];
    }
    const offers: PlanOffer[] = [];
    if (plan_type === PLAN_TYPE_LIMITED) {
        offers.push("upgrade");
    }
    if (!is_on_paid_plan(state)) {
        const org_type = realm_org_type(state.settings_data);
        if (org_type !== undefined && ORG_TYPES_EDUCATION.has(org_type)) {
            offers.push("education_pricing");
        } else if (!is_business_organization(state)) {
            offers.push("sponsorship");
        }
    }
    return offers;
}
