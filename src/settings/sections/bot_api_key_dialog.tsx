// A bot's API key, as show_api_key_modal in zulip/zulip's
// web/src/bot_helper.ts (Apache-2.0).

import "./personal_lists.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createSignal, createUniqueId} from "solid-js";

import {CopyField} from "../../controls/copy_field.tsx";
import {$t} from "../../i18n.ts";
import {RetryIcon} from "../../icons.tsx";
import type {User} from "../../state/types.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsBanner, SettingsButton, SettingsField} from "../settings_controls.tsx";

import {create_bot_api_key} from "./bot_api_key.ts";

// As bot_helper.show_api_key_modal: the key, which the user may copy
// or replace with a new one, after a warning.
export function ApiKeyDialog(props: {bot: User; on_close: () => void}): JSX.Element {
    const id = createUniqueId();
    const {api_key, failure, regenerating, regenerate} = create_bot_api_key(
        () => props.bot.user_id,
    );
    const [confirming, set_confirming] = createSignal(false);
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
    // The dialog only shows the key; its button closes it.
    const close_api_key_dialog = async (): Promise<void> => {
        await Promise.resolve();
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
                    <CopyField text={api_key() ?? ""} label={$t({defaultMessage: "Copy API key"})}>
                        <input
                            id={id}
                            type="text"
                            class="field-input copy-field-value"
                            value={api_key() ?? ""}
                            readonly
                        />
                    </CopyField>
                    <SettingsIconButton
                        class="settings-api-key-regenerate"
                        label={$t({defaultMessage: "Generate new API key"})}
                        icon={RetryIcon}
                        disabled={api_key() === undefined || confirming() || regenerating()}
                        on_click={() => {
                            set_confirming(true);
                        }}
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
                                    void (async () => {
                                        await regenerate();
                                        set_confirming(false);
                                    })();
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
