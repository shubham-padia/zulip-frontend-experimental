// A bot's API key, and the files that carry it: zuliprc and
// botserverrc.

import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {download_file, text_file_url} from "../../links.ts";
import type {AppState, User} from "../../state/types.ts";
import {OUTGOING_WEBHOOK_BOT_TYPE, get_bot_api_key} from "../api/bots.ts";
import {read_setting} from "../settings_data.ts";

import type {BotConfig} from "./bots_data.ts";
import {
    botserver_bots,
    botserverrc_content,
    outgoing_webhook_service,
    realm_bot,
    zuliprc_content,
} from "./bots_data.ts";

// From feature level 463, GET /bots/{bot_id}/api_key gives the key.
const get_bot_api_key_feature_level = 463;

// The bot's API key, from GET /bots/{bot_id}/api_key, or from
// realm_bots on servers before feature level 463.
export async function fetch_api_key(
    state: AppState,
    account: Account,
    bot_id: number,
): Promise<string> {
    const feature_level = read_setting(state.settings_data, "zulip_feature_level", z.number()) ?? 0;
    const known = realm_bot(state, bot_id)?.api_key;
    if (feature_level < get_bot_api_key_feature_level && known !== undefined) {
        return known;
    }
    return get_bot_api_key(account, bot_id);
}

async function bot_config(state: AppState, account: Account, bot: User): Promise<BotConfig> {
    const api_key = await fetch_api_key(state, account, bot.user_id);
    return {
        email: bot.email,
        api_key,
        site: read_setting(state.settings_data, "realm_url", z.string()) ?? window.location.origin,
        token:
            bot.bot_type === OUTGOING_WEBHOOK_BOT_TYPE
                ? outgoing_webhook_service(state, bot.user_id)?.token
                : undefined,
    };
}

export async function bot_zuliprc(state: AppState, account: Account, bot: User): Promise<string> {
    return zuliprc_content(await bot_config(state, account, bot));
}

export async function download_botserverrc(state: AppState, account: Account): Promise<void> {
    const configs = await Promise.all(
        botserver_bots(state).map(async (bot) => bot_config(state, account, bot)),
    );
    download_file(text_file_url(botserverrc_content(configs)), "botserverrc");
}

export async function download_zuliprc(
    state: AppState,
    account: Account,
    bot: User,
): Promise<void> {
    download_file(text_file_url(await bot_zuliprc(state, account, bot)), "zuliprc");
}
