// REST endpoints for organization settings, as zulip/zulip's
// web/src/settings_org.ts, realm_icon.ts, realm_logo.ts and
// settings_realm_domains.ts (Apache-2.0) call them. The server
// confirms every change with a realm or realm_domains event, which
// updates the settings data.

import * as z from "zod/mini";

import type {Account, Params} from "../../api/client.ts";
import {api_request, authorization_header, parse_api_response} from "../../api/client.ts";

// See https://zulip.com/api/update-realm.
export async function update_realm(account: Account, params: Params): Promise<void> {
    await api_request({account, method: "PATCH", path: "/realm", params, schema: z.object({})});
}

// Makes a demo organization permanent, at its new subdomain. Returns
// the organization's new URL.
export async function convert_demo_organization(
    account: Account,
    string_id: string,
): Promise<string> {
    const response = await api_request({
        account,
        method: "PATCH",
        path: "/realm",
        params: {string_id},
        schema: z.object({realm_url: z.string()}),
    });
    return response.realm_url;
}

async function post_file(
    account: Account,
    path: string,
    file: File,
    fields: Record<string, string>,
): Promise<void> {
    const body = new FormData();
    body.append("file", file);
    for (const [name, value] of Object.entries(fields)) {
        body.append(name, value);
    }
    const response = await fetch(`/api/v1${path}`, {
        method: "POST",
        headers: {Authorization: authorization_header(account)},
        body,
    });
    let data: unknown;
    try {
        data = await response.json();
    } catch {
        data = undefined;
    }
    parse_api_response(response, data, z.object({}));
}

// The organization's profile picture.
export async function upload_realm_icon(account: Account, file: File): Promise<void> {
    await post_file(account, "/realm/icon", file, {});
}

export async function delete_realm_icon(account: Account): Promise<void> {
    await api_request({account, method: "DELETE", path: "/realm/icon", schema: z.object({})});
}

// The wide logo, for the light theme or, with night, the dark one.
export async function upload_realm_logo(
    account: Account,
    file: File,
    night: boolean,
): Promise<void> {
    await post_file(account, "/realm/logo", file, {night: JSON.stringify(night)});
}

export async function delete_realm_logo(account: Account, night: boolean): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: "/realm/logo",
        params: {night},
        schema: z.object({}),
    });
}

// The domains of "Restrict to a list of domains".
export async function add_realm_domain(
    account: Account,
    domain: string,
    allow_subdomains: boolean,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/realm/domains",
        params: {domain, allow_subdomains},
        schema: z.object({}),
    });
}

export async function update_realm_domain(
    account: Account,
    domain: string,
    allow_subdomains: boolean,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: `/realm/domains/${encodeURIComponent(domain)}`,
        params: {allow_subdomains},
        schema: z.object({}),
    });
}

export async function remove_realm_domain(account: Account, domain: string): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/realm/domains/${encodeURIComponent(domain)}`,
        schema: z.object({}),
    });
}

// Sends the current user a test of the Welcome Bot's custom message,
// and returns the message's id.
export async function send_test_welcome_bot_message(
    account: Account,
    welcome_message_custom_text: string,
): Promise<number> {
    const response = await api_request({
        account,
        method: "POST",
        path: "/realm/test_welcome_bot_custom_message",
        params: {welcome_message_custom_text},
        schema: z.object({message_id: z.number()}),
    });
    return response.message_id;
}

// See https://zulip.com/api/deactivate-realm. A delay of null keeps
// the data for ever.
export async function deactivate_realm(
    account: Account,
    deletion_delay_days: number | null,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/realm/deactivate",
        params: {deletion_delay_days: JSON.stringify(deletion_delay_days)},
        schema: z.object({}),
    });
}
