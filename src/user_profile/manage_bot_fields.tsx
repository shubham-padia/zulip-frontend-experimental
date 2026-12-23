// The fields that only a bot has, in the user profile's tab to manage
// it, as zulip/zulip's edit_bot_form.hbs (Apache-2.0): its type, owner,
// service, avatar, and what connects programs to it.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createUniqueId} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {DownloadIcon} from "../icons.tsx";
import {EMBEDDED_BOT_TYPE, OUTGOING_WEBHOOK_BOT_TYPE} from "../settings/api/bots.ts";
import {AvatarPicker} from "../settings/controls/avatar_picker.tsx";
import {SettingsCopyButton} from "../settings/controls/settings_copy_button.tsx";
import {SettingsDropdown} from "../settings/controls/settings_dropdown.tsx";
import {SettingsIconButton} from "../settings/controls/settings_icon_button.tsx";
import {error_message} from "../settings/save_status.tsx";
import {bot_zuliprc, download_zuliprc} from "../settings/sections/bot_config.ts";
import {bot_type_label, can_generate_integration_url} from "../settings/sections/bots_data.ts";
import {SettingsField, SettingsSelect, SettingsTextInput} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {is_organization_admin} from "../state/permissions.ts";
import {plain_users} from "../state/plain_state.ts";
import type {User} from "../state/types.ts";
import {strcmp} from "../util.ts";

import type {BotDraft} from "./bot_draft.ts";

export function ManageBotFields(props: {
    bot: User;
    draft: BotDraft;
    on_error: (error: string | undefined) => void;
    // These open dialogs, which cannot be inside the form.
    on_generate_integration_url: () => void;
    on_show_api_key: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const is_outgoing = (): boolean => props.bot.bot_type === OUTGOING_WEBHOOK_BOT_TYPE;
    const is_bot_owner = (): boolean => props.bot.bot_owner_id === state.current_user_id;
    // Active humans, and the current owner even if deactivated, as
    // the web app's owner dropdown.
    const owner_options = createMemo(() =>
        Object.values(plain_users(state))
            .filter(
                (candidate) =>
                    (!candidate.is_bot && candidate.is_active) ||
                    candidate.user_id === props.bot.bot_owner_id,
            )
            .toSorted((a, b) => strcmp(a.full_name, b.full_name))
            .map((candidate) => ({value: candidate.user_id, name: candidate.full_name})),
    );
    const type_id = createUniqueId();
    const owner_field_id = createUniqueId();
    const payload_url_id = createUniqueId();
    const interface_id = createUniqueId();

    return (
        <>
            <SettingsField label={$t({defaultMessage: "Bot type"})} for_id={type_id}>
                <SettingsTextInput
                    id={type_id}
                    value={bot_type_label(props.bot.bot_type)}
                    readonly
                />
            </SettingsField>
            <SettingsField label={$t({defaultMessage: "Bot owner"})} for_id={owner_field_id}>
                <SettingsDropdown
                    id={owner_field_id}
                    value={props.draft.owner_id() ?? undefined}
                    options={owner_options()}
                    disabled={!is_organization_admin(state)}
                    text_if_value_not_in_options={$t({defaultMessage: "No owner"})}
                    on_change={props.draft.set_owner_id}
                />
            </SettingsField>
            <Show when={is_outgoing()}>
                <SettingsField label={$t({defaultMessage: "Endpoint URL"})} for_id={payload_url_id}>
                    <SettingsTextInput
                        id={payload_url_id}
                        type="url"
                        maxlength={2083}
                        value={props.draft.payload_url()}
                        on_input={props.draft.set_payload_url}
                    />
                </SettingsField>
                <SettingsField label={$t({defaultMessage: "Webhook format"})} for_id={interface_id}>
                    <SettingsSelect
                        id={interface_id}
                        value={String(props.draft.interface_type())}
                        options={[
                            {value: "1", label: "Zulip"},
                            {
                                value: "2",
                                label: $t({defaultMessage: "Slack-compatible"}),
                            },
                        ]}
                        on_change={(value) => {
                            props.draft.set_interface_type(Number(value));
                        }}
                    />
                </SettingsField>
            </Show>
            <Show when={props.bot.bot_type === EMBEDDED_BOT_TYPE}>
                <For each={props.draft.config_keys()}>
                    {(key) => {
                        const id = createUniqueId();
                        return (
                            <SettingsField label={key} for_id={id}>
                                <SettingsTextInput
                                    id={id}
                                    value={props.draft.config_data()[key] ?? ""}
                                    on_input={(value) => {
                                        props.draft.set_config_data({
                                            ...props.draft.config_data(),
                                            [key]: value,
                                        });
                                    }}
                                />
                            </SettingsField>
                        );
                    }}
                </For>
            </Show>
            <SettingsField label={$t({defaultMessage: "Avatar"})}>
                <AvatarPicker
                    file={props.draft.avatar()}
                    on_change={props.draft.set_avatar}
                    upload_label={$t({defaultMessage: "Change avatar"})}
                    bot_user_id={props.bot.user_id}
                />
            </SettingsField>
            <Show when={can_generate_integration_url(state, props.bot)}>
                <div class="user-profile-manage-bot-buttons">
                    <Button
                        variant="secondary"
                        onClick={() => {
                            props.on_generate_integration_url();
                        }}
                    >
                        {$t({defaultMessage: "Generate URL for an integration"})}
                    </Button>
                </div>
            </Show>
            <Show when={props.bot.is_active && is_bot_owner()}>
                <SettingsField
                    label={$t({defaultMessage: "Zuliprc configuration"})}
                    help_url="/api/api-keys"
                >
                    <div class="user-profile-manage-bot-buttons">
                        <SettingsIconButton
                            label={$t({defaultMessage: "Download zuliprc"})}
                            icon={DownloadIcon}
                            on_click={() => {
                                void (async () => {
                                    props.on_error(undefined);
                                    try {
                                        await download_zuliprc(state, account, props.bot);
                                    } catch (request_error) {
                                        props.on_error(error_message(request_error));
                                    }
                                })();
                            }}
                        />
                        <SettingsCopyButton
                            label={$t({defaultMessage: "Copy zuliprc"})}
                            text={async () => bot_zuliprc(state, account, props.bot)}
                            on_error={props.on_error}
                        />
                        <Button
                            variant="secondary"
                            onClick={() => {
                                props.on_show_api_key();
                            }}
                        >
                            {$t({defaultMessage: "API key"})}
                        </Button>
                    </div>
                </SettingsField>
            </Show>
        </>
    );
}
