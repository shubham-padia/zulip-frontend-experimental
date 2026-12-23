// Requests of the profile and account & privacy settings. See
// https://zulip.com/api/update-settings,
// https://zulip.com/api/update-profile-data and the endpoints below.

import * as z from "zod/mini";

import type {Account, Params} from "../../api/client.ts";
import {api_request, parse_api_response, while_replacing_session} from "../../api/client.ts";
import {send_settings_in_order} from "../../api/settings.ts";

const empty_schema = z.object({});

// PATCH /settings: user settings, and the name, email, password and
// time zone, which the API changes there too.
export async function update_user_settings(account: Account, params: Params): Promise<void> {
    const request = async (): Promise<void> => {
        await api_request({
            account,
            method: "PATCH",
            path: "/settings",
            params,
            schema: empty_schema,
        });
    };
    // A new password ends the user's sessions, and starts a new one
    // for this browser.
    await send_settings_in_order(account, async () =>
        params["new_password"] === undefined
            ? request()
            : while_replacing_session(account, request),
    );
}

// Sets a custom profile field's value: a string, or a list of user
// ids for a user field.
export async function update_profile_field(
    account: Account,
    field_id: number,
    value: string | number[],
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: "/users/me/profile_data",
        params: {data: [{id: field_id, value}]},
        schema: empty_schema,
    });
}

export async function clear_profile_field(account: Account, field_id: number): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: "/users/me/profile_data",
        params: {data: [field_id]},
        schema: empty_schema,
    });
}

// POST /users/me/avatar, a multipart upload.
export async function upload_avatar(account: Account, file: File): Promise<void> {
    const form = new FormData();
    form.append("file", file, file.name);
    await api_request({
        account,
        method: "POST",
        path: "/users/me/avatar",
        form_data: form,
        schema: empty_schema,
    });
}

export async function delete_avatar(account: Account): Promise<void> {
    await api_request({account, method: "DELETE", path: "/users/me/avatar", schema: empty_schema});
}

// Changes a user's role; the API allows users to change their own.
export async function update_user_role(
    account: Account,
    user_id: number,
    role: number,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: `/users/${user_id}`,
        params: {role},
        schema: empty_schema,
    });
}

// The user's API key, given their password. It confirms the user's
// identity, as the web app asks before showing the key. The server
// ignores the password if the organization has no password
// authentication.
export async function fetch_api_key(account: Account, password: string): Promise<string> {
    const response = await api_request({
        account,
        method: "POST",
        path: "/fetch_api_key",
        params: {password},
        schema: z.object({api_key: z.string()}),
    });
    return response.api_key;
}

// Replaces the API key; the old one stops working at once. The server
// accepts only the old key for this, not the session.
export async function regenerate_api_key(email: string, api_key: string): Promise<string> {
    const credentials = new TextEncoder().encode(`${email}:${api_key}`);
    const response = await fetch("/api/v1/users/me/api_key/regenerate", {
        method: "POST",
        headers: {Authorization: `Basic ${btoa(String.fromCodePoint(...credentials))}`},
        credentials: "omit",
    });
    let data: unknown;
    try {
        data = await response.json();
    } catch {
        data = undefined;
    }
    return parse_api_response(response, data, z.object({api_key: z.string()})).api_key;
}

export async function deactivate_own_user(account: Account): Promise<void> {
    await api_request({account, method: "DELETE", path: "/users/me", schema: empty_schema});
}
