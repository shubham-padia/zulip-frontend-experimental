// Dev login, through the development-only endpoints that list the
// users and that the server's /devlogin/ page posts to. See zerver/views/development/dev_login.py
// in zulip/zulip.

import * as z from "zod/mini";

import {is_redirect, post_form} from "../api/browser_session.ts";
import {ApiError, api_request} from "../api/client.ts";

const server_settings_schema = z.object({
    // Present when the request is for an organization's URL.
    realm_url: z.optional(z.string()),
    realm_name: z.optional(z.string()),
    realm_icon: z.optional(z.string()),
});

const dev_user_schema = z.object({
    email: z.string(),
    realm_url: z.string(),
});

const dev_list_users_schema = z.object({
    direct_admins: z.array(dev_user_schema),
    direct_users: z.array(dev_user_schema),
});

export type DevUsers = {
    realm_name: string | undefined;
    realm_icon: string | undefined;
    // Emails, grouped as on the server's /devlogin/ page.
    admin_emails: string[];
    user_emails: string[];
};

export async function fetch_dev_users(): Promise<DevUsers> {
    const [server_settings, dev_users] = await Promise.all([
        api_request({
            account: undefined,
            method: "GET",
            path: "/server_settings",
            schema: server_settings_schema,
        }),
        api_request({
            account: undefined,
            method: "GET",
            path: "/dev_list_users",
            schema: dev_list_users_schema,
        }),
    ]);
    // The list covers every organization on the server, but an API
    // key can only be fetched for this organization's users.
    const realm_url = server_settings.realm_url;
    const emails_in_realm = (users: {email: string; realm_url: string}[]): string[] =>
        users
            .filter((user) => realm_url === undefined || user.realm_url === realm_url)
            .map((user) => user.email)
            .toSorted();
    return {
        realm_name: server_settings.realm_name,
        realm_icon: server_settings.realm_icon,
        admin_emails: emails_in_realm(dev_users.direct_admins),
        user_emails: emails_in_realm(dev_users.direct_users),
    };
}

// Signs this browser in as a user, without a password.
export async function dev_log_in(email: string): Promise<void> {
    const response = await post_form("/accounts/login/local/", {direct_email: email});
    if (!is_redirect(response)) {
        throw new ApiError({
            msg: response.statusText,
            code: "BAD_RESPONSE",
            http_status: response.status,
        });
    }
}

export type DevLoginErrorKind =
    // The request did not reach the server, or a proxy in front of it
    // could not.
    | "unreachable"
    // The server refused the request: it is a production server, or
    // its DevAuthBackend is off.
    | "dev_login_disabled"
    | "unexpected";

export function dev_login_error_kind(error: unknown): DevLoginErrorKind {
    // fetch() rejects with a TypeError when the network fails.
    if (error instanceof TypeError) {
        return "unreachable";
    }
    if (error instanceof ApiError) {
        if (error.http_status >= 500) {
            return "unreachable";
        }
        if (error.http_status >= 400) {
            return "dev_login_disabled";
        }
    }
    return "unexpected";
}
