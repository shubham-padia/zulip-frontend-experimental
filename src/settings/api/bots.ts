// Requests for administering bots, as zulip/zulip's
// web/src/settings_bots.ts and user_profile.ts (Apache-2.0) make
// them. POST /bots and PATCH /bots/{bot_id} are the web app's
// endpoints for creating and editing bots; they take multipart form
// data, so that an avatar file can go with them. See also
// https://zulip.com/api/get-bot-api-key and
// https://zulip.com/api/deactivate-user.

import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {api_request, authorization_header, parse_api_response} from "../../api/client.ts";

// The API's bot types.
export const GENERIC_BOT_TYPE = 1;
export const INCOMING_WEBHOOK_BOT_TYPE = 2;
export const OUTGOING_WEBHOOK_BOT_TYPE = 3;
export const EMBEDDED_BOT_TYPE = 4;

async function form_request(
    account: Account,
    method: "POST" | "PATCH",
    path: string,
    fields: Record<string, string | undefined>,
    avatar: File | undefined,
): Promise<void> {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) {
        if (value !== undefined) {
            body.append(key, value);
        }
    }
    if (avatar !== undefined) {
        body.append("file-0", avatar);
    }
    const response = await fetch(`/api/v1${path}`, {
        method,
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

export type NewBot = {
    bot_type: number;
    full_name: string;
    short_name: string;
    // For outgoing webhooks: the endpoint URL, and 1 for Zulip's
    // format or 2 for Slack's.
    payload_url?: string;
    interface_type?: number;
    avatar?: File | undefined;
};

export async function create_bot(account: Account, bot: NewBot): Promise<void> {
    const is_outgoing = bot.bot_type === OUTGOING_WEBHOOK_BOT_TYPE;
    await form_request(
        account,
        "POST",
        "/bots",
        {
            bot_type: String(bot.bot_type),
            full_name: bot.full_name,
            short_name: bot.short_name,
            payload_url: is_outgoing ? JSON.stringify(bot.payload_url ?? "") : undefined,
            interface_type: is_outgoing ? String(bot.interface_type ?? 1) : undefined,
        },
        bot.avatar,
    );
}

// Only the fields given change.
export type BotChanges = {
    full_name?: string;
    // From feature level 447.
    short_name?: string;
    role?: number;
    bot_owner_id?: number;
    service_payload_url?: string;
    service_interface?: number;
    // An embedded bot's configuration.
    config_data?: Record<string, string>;
    avatar?: File;
};

export async function update_bot(
    account: Account,
    bot_id: number,
    changes: BotChanges,
): Promise<void> {
    await form_request(
        account,
        "PATCH",
        `/bots/${bot_id}`,
        {
            full_name: changes.full_name,
            short_name: changes.short_name,
            role: changes.role === undefined ? undefined : String(changes.role),
            bot_owner_id:
                changes.bot_owner_id === undefined ? undefined : String(changes.bot_owner_id),
            service_payload_url:
                changes.service_payload_url === undefined
                    ? undefined
                    : JSON.stringify(changes.service_payload_url),
            service_interface:
                changes.service_interface === undefined
                    ? undefined
                    : String(changes.service_interface),
            config_data:
                changes.config_data === undefined ? undefined : JSON.stringify(changes.config_data),
        },
        changes.avatar,
    );
}

export async function deactivate_bot(account: Account, bot_id: number): Promise<void> {
    await api_request({account, method: "DELETE", path: `/bots/${bot_id}`, schema: z.object({})});
}

export async function reactivate_user(account: Account, user_id: number): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: `/users/${user_id}/reactivate`,
        schema: z.object({}),
    });
}

const api_key_schema = z.object({api_key: z.string()});

// From feature level 463. Before, realm_bots carried each bot's key.
export async function get_bot_api_key(account: Account, bot_id: number): Promise<string> {
    const response = await api_request({
        account,
        method: "GET",
        path: `/bots/${bot_id}/api_key`,
        schema: api_key_schema,
    });
    return response.api_key;
}

export async function regenerate_bot_api_key(account: Account, bot_id: number): Promise<string> {
    const response = await api_request({
        account,
        method: "POST",
        path: `/bots/${bot_id}/api_key/regenerate`,
        schema: api_key_schema,
    });
    return response.api_key;
}
