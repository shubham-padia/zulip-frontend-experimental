// A bot's API key while a part of the settings shows it, with what
// went wrong when it was fetched or replaced.

import type {Accessor} from "solid-js";
import {createSignal, onSettled} from "solid-js";

import {error_text} from "../../api/error_text.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {regenerate_bot_api_key} from "../api/bots.ts";
import {error_message} from "../save_status.tsx";

import {fetch_api_key} from "./bot_config.ts";

export type BotApiKey = {
    // Undefined until the server has sent it.
    api_key: Accessor<string | undefined>;
    failure: Accessor<string | undefined>;
    // Whether the key is being fetched again after that failed.
    retrying: Accessor<boolean>;
    retry: () => Promise<void>;
    regenerating: Accessor<boolean>;
    regenerate: () => Promise<void>;
};

// Fetches the key once what shows it is there.
export function create_bot_api_key(bot_id: () => number): BotApiKey {
    const {state, account} = use_app();
    const [api_key, set_api_key] = createSignal<string | undefined>(undefined);
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    const [regenerating, set_regenerating] = createSignal(false);
    const [retrying, set_retrying] = createSignal(false);
    const load = async (): Promise<void> => {
        try {
            set_api_key(await fetch_api_key(state, account, bot_id()));
            set_failure(undefined);
        } catch (error) {
            set_failure(error_text(error));
        }
    };
    onSettled(() => {
        void load();
    });
    return {
        api_key,
        failure,
        retrying,
        async retry() {
            set_retrying(true);
            await load();
            set_retrying(false);
        },
        regenerating,
        async regenerate() {
            set_regenerating(true);
            set_failure(undefined);
            try {
                set_api_key(await regenerate_bot_api_key(account, bot_id()));
            } catch (error) {
                set_failure(
                    $t(
                        {defaultMessage: "Failed to generate new API key: {error}"},
                        {error: error_message(error)},
                    ),
                );
            } finally {
                set_regenerating(false);
            }
        },
    };
}
