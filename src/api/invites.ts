// Requests to invite users to the organization, as zulip/zulip's
// web/src/invite.ts (Apache-2.0) makes them.

import * as z from "zod/mini";

import type {Account, Params} from "./client.ts";
import {ApiError, api_request} from "./client.ts";

// What an email invitation and an invitation link have in common.
export type Invitation = {
    // The role new users get: 100 owner, 200 administrator, 300
    // moderator, 400 member or 600 guest.
    invite_as: number;
    // Minutes until the invitation expires, or null for never.
    expires_in_minutes: number | null;
    // The organization's default channels, or the channels listed.
    include_realm_default_subscriptions: boolean;
    stream_ids: number[];
    group_ids: number[];
    // The Welcome Bot's message, instead of the organization's.
    welcome_message_custom_text?: string;
};

function invitation_params(invitation: Invitation): Params {
    return {
        invite_as: invitation.invite_as,
        invite_expires_in_minutes: JSON.stringify(invitation.expires_in_minutes),
        include_realm_default_subscriptions: invitation.include_realm_default_subscriptions,
        stream_ids: invitation.stream_ids,
        group_ids: invitation.group_ids,
        welcome_message_custom_text: invitation.welcome_message_custom_text,
    };
}

// See https://zulip.com/api/send-invites.
export async function send_invites(
    account: Account,
    invitation: Invitation & {emails: string[]; notify_referrer_on_join: boolean},
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/invites",
        params: {
            ...invitation_params(invitation),
            invitee_emails: invitation.emails.join(","),
            notify_referrer_on_join: invitation.notify_referrer_on_join,
        },
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

// A reusable invitation link. See
// https://zulip.com/api/create-invite-link.
export async function create_invite_link(
    account: Account,
    invitation: Invitation,
    signal?: AbortSignal,
): Promise<string> {
    const response = await api_request({
        account,
        method: "POST",
        path: "/invites/multiuse",
        params: invitation_params(invitation),
        schema: z.object({invite_link: z.string()}),
        ...(signal !== undefined && {signal}),
    });
    return response.invite_link;
}

const invitation_failed_schema = z.object({
    code: z.literal("INVITATION_FAILED"),
    // Each email that failed, why, and whether it is a deactivated
    // user's.
    errors: z.array(z.tuple([z.string(), z.string(), z.boolean()])),
    // Whether the other emails were invited.
    sent_invitations: z.boolean(),
    license_limit_reached: z.boolean(),
    daily_limit_reached: z.boolean(),
});
export type InvitationFailure = z.infer<typeof invitation_failed_schema> & {msg: string};

// The details of an error from send_invites that did not invite
// some, or all, of the emails.
export function invitation_failure(error: unknown): InvitationFailure | undefined {
    if (!(error instanceof ApiError)) {
        return undefined;
    }
    const parsed = invitation_failed_schema.safeParse(error.body);
    return parsed.success ? {...parsed.data, msg: error.message} : undefined;
}
