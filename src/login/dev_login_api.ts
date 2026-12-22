// Dev login, through the development-only endpoints that list the
// users and that the server's /devlogin/ page posts to. See zerver/views/development/dev_login.py
// in zulip/zulip.

import * as z from "zod/mini";

import {is_redirect, post_form} from "../api/browser_session.ts";
import {ApiError, api_request} from "../api/client.ts";

const dev_user_schema = z.object({
    email: z.string(),
    realm_url: z.string(),
});

const dev_list_users_schema = z.object({
    direct_admins: z.array(dev_user_schema),
    direct_users: z.array(dev_user_schema),
});

export type DevUsers = {
    // Emails, grouped as on the server's /devlogin/ page.
    admin_emails: string[];
    user_emails: string[];
};

export async function fetch_dev_users(realm_url: string): Promise<DevUsers> {
    const dev_users = await api_request({
        account: undefined,
        method: "GET",
        path: "/dev_list_users",
        schema: dev_list_users_schema,
    });
    // The list covers every organization on the server, but only this
    // organization's users can log in here.
    const emails_in_realm = (users: {email: string; realm_url: string}[]): string[] =>
        users
            .filter((user) => user.realm_url === realm_url)
            .map((user) => user.email)
            .toSorted();
    return {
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
