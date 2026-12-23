// What the user profile's tab to manage a user or bot sends: only what
// differs from the server's values, as zulip/zulip's user_profile.ts
// (Apache-2.0).

import type {ProfileDataChange, UserChange} from "../api/user_profile.ts";
import {parse_user_ids, profile_field_types} from "../custom_profile_fields.ts";
import type {BotChanges} from "../settings/api/bots.ts";
import {EMBEDDED_BOT_TYPE, OUTGOING_WEBHOOK_BOT_TYPE} from "../settings/api/bots.ts";
import {
    bot_short_name,
    embedded_bot_config,
    outgoing_webhook_service,
} from "../settings/sections/bots_data.ts";
import type {ProfileField} from "../settings/sections/profile_field_data.ts";
import type {AppState, User} from "../state/types.ts";

// The changes to send: only what differs from the server's values.
export function user_changes(user: User, full_name: string, role: number): UserChange {
    const change: UserChange = {};
    if (full_name.trim() !== user.full_name) {
        change.full_name = full_name.trim();
    }
    if (role !== user.role) {
        change.role = role;
    }
    return change;
}

// The custom profile fields to send, from the edited values by field
// id: only what differs from the server's values.
export function profile_data_changes(
    user: User,
    fields: ProfileField[],
    edited: Record<number, string>,
): ProfileDataChange[] {
    return fields.flatMap(({id, type}) => {
        const value = edited[id];
        if (value === undefined || value === (user.profile_data[id]?.value ?? "")) {
            return [];
        }
        return {id, value: type === profile_field_types.user ? parse_user_ids(value) : value};
    });
}

// A bot's fields beyond a user's, as the web app's edit_bot_form.hbs.
export type BotFields = {
    short_name: string;
    owner_id: number | null;
    payload_url: string;
    interface_type: number;
    config_data: Record<string, string>;
};

export function bot_fields(state: AppState, bot: User): BotFields {
    const service = outgoing_webhook_service(state, bot.user_id);
    return {
        short_name: bot_short_name(bot.email),
        owner_id: bot.bot_owner_id,
        payload_url: service?.base_url ?? "",
        interface_type: service?.interface ?? 1,
        config_data: embedded_bot_config(state, bot.user_id) ?? {},
    };
}

// The changes to send for a bot: only what differs from the server's
// values, with the avatar if one was chosen.
export function bot_changes(
    state: AppState,
    bot: User,
    change: UserChange,
    fields: BotFields,
    avatar: File | undefined,
): BotChanges {
    const initial = bot_fields(state, bot);
    const result: BotChanges = {...change};
    if (fields.short_name.trim() !== initial.short_name) {
        result.short_name = fields.short_name.trim();
    }
    if (fields.owner_id !== null && fields.owner_id !== initial.owner_id) {
        result.bot_owner_id = fields.owner_id;
    }
    if (bot.bot_type === OUTGOING_WEBHOOK_BOT_TYPE) {
        if (fields.payload_url.trim() !== initial.payload_url) {
            result.service_payload_url = fields.payload_url.trim();
        }
        if (fields.interface_type !== initial.interface_type) {
            result.service_interface = fields.interface_type;
        }
    }
    if (
        bot.bot_type === EMBEDDED_BOT_TYPE &&
        Object.entries(fields.config_data).some(
            ([key, value]) => value !== initial.config_data[key],
        )
    ) {
        result.config_data = fields.config_data;
    }
    if (avatar !== undefined) {
        result.avatar = avatar;
    }
    return result;
}
