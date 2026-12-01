// Requests of the profile and account & privacy settings. See
// https://zulip.com/api/update-settings,
// https://zulip.com/api/update-profile-data and the endpoints below.

import * as z from "zod/mini";

import type {Account, Params} from "../../api/client.ts";
import {api_request, authorization_header, parse_api_response} from "../../api/client.ts";

const empty_schema = z.object({});

// PATCH /settings: user settings, and the name, email, password and
// time zone, which the API changes there too.
export async function update_user_settings(account: Account, params: Params): Promise<void> {
    await api_request({account, method: "PATCH", path: "/settings", params, schema: empty_schema});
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
    const response = await fetch("/api/v1/users/me/avatar", {
        method: "POST",
        headers: {Authorization: authorization_header(account)},
        body: form,
    });
    let data: unknown;
    try {
        data = await response.json();
    } catch {
        data = undefined;
    }
    parse_api_response(response, data, empty_schema);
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

// POST /fetch_api_key: the API key, given the user's password. It
// confirms the user's identity, as the web app asks before showing
// the key.
export async function fetch_api_key(username: string, password: string): Promise<string> {
    const response = await api_request({
        account: undefined,
        method: "POST",
        path: "/fetch_api_key",
        params: {username, password},
        schema: z.object({api_key: z.string()}),
    });
    return response.api_key;
}

// Replaces the API key; the old one stops working at once.
export async function regenerate_api_key(account: Account): Promise<string> {
    const response = await api_request({
        account,
        method: "POST",
        path: "/users/me/api_key/regenerate",
        schema: z.object({api_key: z.string()}),
    });
    return response.api_key;
}

export async function deactivate_own_user(account: Account): Promise<void> {
    await api_request({account, method: "DELETE", path: "/users/me", schema: empty_schema});
}
