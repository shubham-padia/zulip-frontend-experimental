// REST endpoints for personal settings, the organization's defaults
// for new users, and channels' own notification settings. See
// https://zulip.com/api/update-settings,
// https://zulip.com/api/update-realm-user-settings-defaults and
// https://zulip.com/api/update-subscription-settings.

import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {api_request} from "../../api/client.ts";
import type {SettingValue} from "../user_settings_fields.ts";

export async function update_user_settings(
    account: Account,
    settings: Record<string, SettingValue>,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: "/settings",
        params: settings,
        schema: z.object({}),
    });
}

export async function update_realm_user_settings_defaults(
    account: Account,
    settings: Record<string, SettingValue>,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: "/realm/user_settings_defaults",
        params: settings,
        schema: z.object({}),
    });
}

// Sets other users' settings, as an administrator may from feature
// level 444, such as to reset them to the organization's defaults.
export async function update_users_settings(
    account: Account,
    target_users: {user_ids: number[]; skip_if_already_edited: boolean},
    settings: Record<string, SettingValue>,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: "/settings",
        params: {...settings, target_users},
        schema: z.object({}),
    });
}

export type SubscriptionPropertyChange = {
    stream_id: number;
    property: string;
    value: boolean;
};

export async function update_subscription_properties(
    account: Account,
    changes: SubscriptionPropertyChange[],
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/users/me/subscriptions/properties",
        params: {subscription_data: changes},
        schema: z.object({}),
    });
}
