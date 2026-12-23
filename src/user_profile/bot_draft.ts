// The edited values of a bot's fields beyond a user's, before they are
// saved from the user profile's tab to manage the bot.

import type {Accessor} from "solid-js";
import {createMemo, createSignal} from "solid-js";

import type {UserChange} from "../api/user_profile.ts";
import {create_form_value} from "../forms/form_value.ts";
import type {BotChanges} from "../settings/api/bots.ts";
import {use_app} from "../state/app_context.ts";
import type {User} from "../state/types.ts";

import {bot_changes, bot_fields} from "./manage_changes.ts";

export type BotDraft = {
    short_name: Accessor<string>;
    set_short_name: (value: string) => void;
    owner_id: Accessor<number | null>;
    set_owner_id: (value: number) => void;
    payload_url: Accessor<string>;
    set_payload_url: (value: string) => void;
    interface_type: Accessor<number>;
    set_interface_type: (value: number) => void;
    config_data: Accessor<Record<string, string>>;
    set_config_data: (value: Record<string, string>) => void;
    // The names of the settings of an embedded bot.
    config_keys: Accessor<string[]>;
    // Undefined until the user chooses a new one.
    avatar: Accessor<File | undefined>;
    set_avatar: (value: File | undefined) => void;
    changes: Accessor<BotChanges>;
};

export function create_bot_draft(
    bot: Accessor<User>,
    // The changes to the name and role, which users have too.
    user_change: Accessor<UserChange>,
): BotDraft {
    const {state} = use_app();
    const server_bot = createMemo(() => bot_fields(state, bot()));
    const [short_name, set_short_name] = create_form_value(() => server_bot().short_name);
    const [owner_id, set_owner_id] = create_form_value(() => server_bot().owner_id);
    const [payload_url, set_payload_url] = create_form_value(() => server_bot().payload_url);
    const [interface_type, set_interface_type] = create_form_value(
        () => server_bot().interface_type,
    );
    const [config_data, set_config_data] = create_form_value(() => server_bot().config_data);
    const [avatar, set_avatar] = createSignal<File | undefined>(undefined);

    const changes = createMemo(() =>
        bot_changes(
            state,
            bot(),
            user_change(),
            {
                short_name: short_name(),
                owner_id: owner_id(),
                payload_url: payload_url(),
                interface_type: interface_type(),
                config_data: config_data(),
            },
            avatar(),
        ),
    );

    return {
        short_name,
        set_short_name,
        owner_id,
        set_owner_id,
        payload_url,
        set_payload_url,
        interface_type,
        set_interface_type,
        config_data,
        set_config_data,
        config_keys: () => Object.keys(server_bot().config_data),
        avatar,
        set_avatar,
        changes,
    };
}
