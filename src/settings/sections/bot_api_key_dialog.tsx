// A bot's API key, as show_api_key_modal in zulip/zulip's
// web/src/bot_helper.ts (Apache-2.0).

import "./personal_lists.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createSignal, createUniqueId, onSettled} from "solid-js";

import {error_text} from "../../api/error_text.ts";
import {$t} from "../../i18n.ts";
import {RetryIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import type {User} from "../../state/types.ts";
import {regenerate_bot_api_key} from "../api/bots.ts";
import {SettingsCopyButton} from "../controls/settings_copy_button.tsx";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {error_message} from "../save_status.tsx";
import {SettingsBanner, SettingsButton, SettingsField} from "../settings_controls.tsx";

import {fetch_api_key} from "./bot_config.ts";

// As bot_helper.show_api_key_modal: the key, which the user may copy
// or replace with a new one, after a warning.
export function ApiKeyDialog(props: {bot: User; on_close: () => void}): JSX.Element {
    const {state, account} = use_app();
    const id = createUniqueId();
    const [api_key, set_api_key] = createSignal<string | undefined>(undefined);
    const [confirming, set_confirming] = createSignal(false);
    const [regenerating, set_regenerating] = createSignal(false);
    // As the web app, asking puts the focus on Cancel, so that
    // pressing Enter twice does not generate a new key, and it goes
    // back to the button afterwards.
    let key_row: HTMLDivElement | undefined;
    createEffect(
        confirming,
        (is_confirming) => {
            key_row
                ?.closest("dialog")
                ?.querySelector<HTMLButtonElement>(
                    is_confirming
                        ? ":scope .settings-api-key-cancel"
                        : ":scope .settings-api-key-regenerate",
                )
                ?.focus();
        },
        {defer: true},
    );
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    async function load_api_key(): Promise<void> {
        try {
            set_api_key(await fetch_api_key(state, account, props.bot.user_id));
        } catch (error) {
            set_failure(error_text(error));
        }
    }
    onSettled(() => {
        void load_api_key();
    });
    // The dialog only shows the key; its button closes it.
    const close_api_key_dialog = async (): Promise<void> => {
        await Promise.resolve();
    };
    const read_api_key = async (): Promise<string> => {
        await Promise.resolve();
        return api_key() ?? "";
    };
    const regenerate = async (): Promise<void> => {
        set_regenerating(true);
        set_failure(undefined);
        try {
            set_api_key(await regenerate_bot_api_key(account, props.bot.user_id));
        } catch (error) {
            set_failure(
                $t(
                    {defaultMessage: "Failed to generate new API key: {error}"},
                    {error: error_message(error)},
                ),
            );
        } finally {
            set_regenerating(false);
            set_confirming(false);
        }
    };
    return (
        <SettingsDialog
            title={$t({defaultMessage: "API key for {bot_name}"}, {bot_name: props.bot.full_name})}
            submit_label={$t({defaultMessage: "Close"})}
            single_button
            on_close={props.on_close}
            on_submit={close_api_key_dialog}
        >
            <SettingsField label={$t({defaultMessage: "API key"})} for_id={id}>
                <div
                    ref={(element) => {
                        key_row = element;
                    }}
                    class="settings-api-key-row"
                >
                    <input
                        id={id}
                        type="text"
                        class="field-input settings-text-input settings-api-key-input"
                        value={api_key() ?? ""}
                        readonly
                    />
                    <SettingsIconButton
                        class="settings-api-key-regenerate"
                        label={$t({defaultMessage: "Generate new API key"})}
                        icon={RetryIcon}
                        disabled={api_key() === undefined || confirming() || regenerating()}
                        on_click={() => {
                            set_confirming(true);
                        }}
                    />
                    <SettingsCopyButton
                        label={$t({defaultMessage: "Copy API key"})}
                        text={read_api_key}
                        on_error={set_failure}
                    />
                </div>
            </SettingsField>
            <Show when={confirming()}>
                <SettingsBanner
                    variant="warning"
                    buttons={
                        <>
                            <SettingsButton
                                class="settings-api-key-cancel"
                                variant="neutral"
                                size="compact"
                                disabled={regenerating()}
                                on_click={() => {
                                    set_confirming(false);
                                }}
                            >
                                {$t({defaultMessage: "Cancel"})}
                            </SettingsButton>
                            <SettingsButton
                                variant="quiet"
                                size="compact"
                                disabled={regenerating()}
                                on_click={() => {
                                    void regenerate();
                                }}
                            >
                                {$t({defaultMessage: "Generate new key"})}
                            </SettingsButton>
                        </>
                    }
                >
                    {$t({
                        defaultMessage:
                            "This invalidates the current API key. Integrations using the old key will stop working.",
                    })}
                </SettingsBanner>
            </Show>
            <Show when={failure()}>
                {(message) => (
                    <p class="settings-dialog-text settings-text-failed" role="alert">
                        {message()}
                    </p>
                )}
            </Show>
        </SettingsDialog>
    );
}
