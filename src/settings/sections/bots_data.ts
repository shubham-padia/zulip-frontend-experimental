// The data behind the bots sections, as zulip/zulip's
// web/src/settings_bots.ts, bot_data.ts and bot_helper.ts
// (Apache-2.0): which bots to list, what the current user may do
// with each, and the zuliprc file of a bot.

import * as z from "zod/mini";

import {group_setting_value_schema} from "../../api/register.ts";
import {$t} from "../../i18n.ts";
import {
    is_organization_admin,
    user_has_permission_for_group_setting,
} from "../../state/permissions.ts";
import {plain_users} from "../../state/plain_state.ts";
import type {AppState, User} from "../../state/types.ts";
import {
    EMBEDDED_BOT_TYPE,
    GENERIC_BOT_TYPE,
    INCOMING_WEBHOOK_BOT_TYPE,
    OUTGOING_WEBHOOK_BOT_TYPE,
} from "../api/bots.ts";
import {read_setting} from "../settings_data.ts";

type BotsState = AppState;

export function bot_type_label(bot_type: number | null): string {
    switch (bot_type) {
        case GENERIC_BOT_TYPE:
            return $t({defaultMessage: "Generic bot"});
        case INCOMING_WEBHOOK_BOT_TYPE:
            return $t({defaultMessage: "Incoming webhook"});
        case OUTGOING_WEBHOOK_BOT_TYPE:
            return $t({defaultMessage: "Outgoing webhook"});
        case EMBEDDED_BOT_TYPE:
            return $t({defaultMessage: "Embedded bot"});
        default:
            return "";
    }
}

export function bot_owner(state: BotsState, bot: User): User | undefined {
    return bot.bot_owner_id === null ? undefined : state.users[bot.bot_owner_id];
}

// The bots of the "Your bots" tab, which the current user owns, or of
// "All bots", with system bots such as Notification Bot, which no one
// can manage.
export function list_bots(
    state: BotsState,
    tab: "all-bots" | "your-bots",
    active: boolean,
): User[] {
    return Object.values(plain_users(state)).filter(
        (bot) =>
            bot.is_bot &&
            bot.is_active === active &&
            (tab === "all-bots" || bot.bot_owner_id === state.current_user_id),
    );
}

// As settings_bots.bot_info: the owner and administrators may manage
// a bot.
export function can_manage_bot(state: BotsState, bot: User): boolean {
    return is_organization_admin(state) || bot.bot_owner_id === state.current_user_id;
}

// The owner may download a generic bot's zuliprc from its row.
export function can_download_zuliprc(state: BotsState, bot: User): boolean {
    return bot.bot_owner_id === state.current_user_id && bot.bot_type === GENERIC_BOT_TYPE;
}

// Whoever may manage an incoming webhook bot may generate the URL
// that integrations post to, which carries its API key.
export function can_generate_integration_url(state: BotsState, bot: User): boolean {
    return can_manage_bot(state, bot) && bot.bot_type === INCOMING_WEBHOOK_BOT_TYPE;
}

function has_realm_permission(state: BotsState, setting_name: string): boolean {
    const value = read_setting(
        state.settings_data,
        `realm_${setting_name}`,
        group_setting_value_schema,
    );
    return (
        value !== undefined &&
        user_has_permission_for_group_setting(value, setting_name, "realm", state)
    );
}

// The bot types the current user may create, as
// settings_bots.get_allowed_bot_types: every type with
// can_create_bots_group, and only incoming webhooks, which can only
// send messages, with can_create_write_only_bots_group. Embedded bots
// are experimental, and off on production servers.
export function allowed_bot_types(state: BotsState): number[] {
    if (has_realm_permission(state, "can_create_bots_group")) {
        return [
            GENERIC_BOT_TYPE,
            INCOMING_WEBHOOK_BOT_TYPE,
            OUTGOING_WEBHOOK_BOT_TYPE,
            ...(state.page_params.embedded_bots_enabled ? [EMBEDDED_BOT_TYPE] : []),
        ];
    }
    if (has_realm_permission(state, "can_create_write_only_bots_group")) {
        return [INCOMING_WEBHOOK_BOT_TYPE];
    }
    return [];
}

const embedded_service_schema = z.object({
    name: z.string(),
    // The options of the bot's code, with an example of each.
    config: z.record(z.string(), z.string()),
});

export type EmbeddedService = z.infer<typeof embedded_service_schema>;

// The bots whose code the server can run.
export function embedded_services(state: BotsState): EmbeddedService[] {
    return (
        read_setting(
            state.settings_data,
            "realm_embedded_bots",
            z.array(embedded_service_schema),
        ) ?? []
    );
}

// An outgoing webhook's service, or an embedded bot's, which has
// config_data in place of the URL and interface.
const service_schema = z.looseObject({
    base_url: z.optional(z.string()),
    interface: z.optional(z.number()),
    token: z.optional(z.string()),
    config_data: z.optional(z.record(z.string(), z.string())),
});

const realm_bot_schema = z.looseObject({
    user_id: z.number(),
    services: z.optional(z.array(service_schema)),
    // Before feature level 474.
    api_key: z.optional(z.string()),
});

export type RealmBot = z.infer<typeof realm_bot_schema>;

// The bot's entry in realm_bots, which the current user can
// administer, if any.
export function realm_bot(state: BotsState, user_id: number): RealmBot | undefined {
    const bots = read_setting(state.settings_data, "realm_bots", z.array(realm_bot_schema));
    return bots?.find((bot) => bot.user_id === user_id);
}

// An embedded bot's configuration, as its service's config_data.
export function embedded_bot_config(
    state: BotsState,
    user_id: number,
): Record<string, string> | undefined {
    return realm_bot(state, user_id)?.services?.[0]?.config_data;
}

export function outgoing_webhook_service(
    state: BotsState,
    user_id: number,
): z.infer<typeof service_schema> | undefined {
    return realm_bot(state, user_id)?.services?.[0];
}

export type BotConfig = {
    email: string;
    api_key: string;
    site: string;
    // An outgoing webhook's, for the Botserver.
    token?: string | undefined;
};

// As bot_helper.generate_bot_config_file_content.
function config_section(heading: string, options: BotConfig): string {
    const lines = [
        heading,
        `email=${options.email}`,
        `key=${options.api_key}`,
        `site=${options.site}`,
        ...(options.token === undefined ? [] : [`token=${options.token}`]),
    ];
    // Some tools need a newline at the end of the file.
    return `${lines.join("\n")}\n`;
}

// A zuliprc file, which signs API requests as a user or a bot.
export function zuliprc_content(bot: BotConfig): string {
    return config_section("[api]", bot);
}

// The configuration of a Zulip Botserver that runs the bots. Whoever
// sets it up fills in the name of each bot's code as its heading.
export function botserverrc_content(bots: readonly BotConfig[]): string {
    return bots.map((bot) => config_section("[]", bot)).join("");
}

// The bots that the user can run on a Zulip Botserver.
export function botserver_bots(state: BotsState): User[] {
    return list_bots(state, "your-bots", true).filter(
        (bot) => bot.bot_type === OUTGOING_WEBHOOK_BOT_TYPE,
    );
}

// As user_profile.show_edit_bot_info_modal: the part of a bot's email
// before "-bot@", which the user may change.
export function bot_short_name(email: string): string {
    const local = email.slice(0, email.lastIndexOf("@"));
    return local.endsWith("-bot") ? local.slice(0, -"-bot".length) : local;
}

// As bot_helper.validate_bot_short_name, adapted from Django's
// EmailValidator.
export function is_valid_bot_short_name(value: string): boolean {
    return /^[\w!#$%&'*+/=?^`{|}~-]+(\.[\w!#$%&'*+/=?^`{|}~-]+)*$/i.test(value);
}
