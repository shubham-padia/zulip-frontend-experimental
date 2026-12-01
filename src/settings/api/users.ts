// Requests of the organization's user lists, as zulip/zulip's
// web/src/settings_users.ts, settings_bots.ts and settings_invites.ts
// make them (Apache-2.0).

import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {api_request} from "../../api/client.ts";

const empty_schema = z.object({});

export type ProfileDataChange = {id: number; value: string | number[]};

export async function update_user(
    account: Account,
    user_id: number,
    changes: {full_name?: string; role?: number; profile_data?: ProfileDataChange[]},
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: `/users/${user_id}`,
        params: changes,
        schema: empty_schema,
    });
}

// What else to delete when deactivating a user: keys such as
// "delete_profile" or "delete_direct_messages".
export type DeactivationActions = Partial<Record<string, true>>;

export async function deactivate_user(
    account: Account,
    user_id: number,
    options: {actions: DeactivationActions; notification_comment?: string},
): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/users/${user_id}`,
        params: {
            actions: options.actions,
            deactivation_notification_comment: options.notification_comment,
        },
        schema: empty_schema,
    });
}

export async function deactivate_own_user(account: Account): Promise<void> {
    await api_request({account, method: "DELETE", path: "/users/me", schema: empty_schema});
}

// Reactivates a user or a bot.
export async function reactivate_user(account: Account, user_id: number): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: `/users/${user_id}/reactivate`,
        schema: empty_schema,
    });
}

export async function update_bot(
    account: Account,
    bot_id: number,
    changes: {full_name?: string; role?: number; bot_owner_id?: number},
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: `/bots/${bot_id}`,
        params: changes,
        schema: empty_schema,
    });
}

export async function deactivate_bot(account: Account, bot_id: number): Promise<void> {
    await api_request({account, method: "DELETE", path: `/bots/${bot_id}`, schema: empty_schema});
}

// From feature level 463; before, realm_bots carried the API keys.
export async function get_bot_api_key(account: Account, bot_id: number): Promise<string> {
    const response = await api_request({
        account,
        method: "GET",
        path: `/bots/${bot_id}/api_key`,
        schema: z.object({api_key: z.string()}),
    });
    return response.api_key;
}

const invite_base_schema = z.object({
    id: z.number(),
    invited_by_user_id: z.number(),
    // Seconds since the epoch; expiry_date is null for invitations
    // that never expire.
    invited: z.number(),
    expiry_date: z.nullable(z.number()),
    invited_as: z.number(),
});

export const invite_schema = z.union([
    z.extend(invite_base_schema, {is_multiuse: z.literal(false), email: z.string()}),
    z.extend(invite_base_schema, {is_multiuse: z.literal(true), link_url: z.string()}),
]);
export type Invite = z.infer<typeof invite_schema>;

// Administrators get every unexpired invitation; others, their own.
export async function get_invites(account: Account): Promise<Invite[]> {
    const response = await api_request({
        account,
        method: "GET",
        path: "/invites",
        schema: z.object({invites: z.array(invite_schema)}),
    });
    return response.invites;
}

export async function revoke_invite(account: Account, invite: Invite): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: invite.is_multiuse ? `/invites/multiuse/${invite.id}` : `/invites/${invite.id}`,
        schema: empty_schema,
    });
}

export async function resend_invite(account: Account, invite_id: number): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: `/invites/${invite_id}/resend`,
        schema: empty_schema,
    });
}
