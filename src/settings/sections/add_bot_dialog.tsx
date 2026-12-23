// The dialog that adds a bot, as zulip/zulip's
// web/src/settings_bots.ts (Apache-2.0), and the field for a bot's
// email address, which the profile's Manage bot tab shares.

import "./personal_lists.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {UserError} from "../../api/error_text.ts";
import {AddEmailBanner} from "../../demo_organizations/add_email_banner.tsx";
import {create_form_value} from "../../forms/form_value.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {EMBEDDED_BOT_TYPE, OUTGOING_WEBHOOK_BOT_TYPE, create_bot} from "../api/bots.ts";
import {AvatarPicker} from "../controls/avatar_picker.tsx";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsField, SettingsSelect, SettingsTextInput} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";

import {email_not_configured} from "./account_data.ts";
import {bot_type_label, embedded_services, is_valid_bot_short_name} from "./bots_data.ts";

// From feature level 447, PATCH /bots/{bot_id} takes a short_name.
export const bot_short_name_feature_level = 447;

function invalid_short_name_message(): string {
    return $t({defaultMessage: "Please only use characters that are valid in an email address"});
}

// A bot's email: the short name the user types, and the fixed rest.
export function ShortNameInput(props: {
    id: string;
    value: string;
    on_input: (value: string) => void;
    disabled?: boolean;
}): JSX.Element {
    const {state} = use_app();
    const domain = (): string =>
        read_setting(state.settings_data, "realm_bot_domain", z.string()) ?? "";
    return (
        <div class="settings-input-with-suffix">
            <SettingsTextInput
                id={props.id}
                value={props.value}
                placeholder={$t({defaultMessage: "cookie"})}
                maxlength={100}
                disabled={props.disabled ?? false}
                on_input={props.on_input}
            />
            <span class="settings-input-suffix">-bot@{domain()}</span>
        </div>
    );
}

export function AddBotDialog(props: {
    bot_types: readonly number[];
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const ids = {
        type: createUniqueId(),
        name: createUniqueId(),
        short_name: createUniqueId(),
        payload_url: createUniqueId(),
        interface_type: createUniqueId(),
        service: createUniqueId(),
    };
    // As the web app, an incoming webhook is chosen at first, when
    // the user may create one.
    const [bot_type, set_bot_type] = create_form_value(() =>
        props.bot_types.includes(2) ? 2 : (props.bot_types[0] ?? 2),
    );
    const [full_name, set_full_name] = createSignal("");
    const [short_name, set_short_name] = createSignal("");
    const [payload_url, set_payload_url] = createSignal("");
    const [interface_type, set_interface_type] = createSignal("1");
    const [avatar, set_avatar] = createSignal<File | undefined>(undefined);
    const is_outgoing = (): boolean => bot_type() === OUTGOING_WEBHOOK_BOT_TYPE;
    const is_embedded = (): boolean => bot_type() === EMBEDDED_BOT_TYPE;
    const services = createMemo(() => embedded_services(state));
    const [service_name, set_service_name] = create_form_value(() => services()[0]?.name ?? "");
    const service = createMemo(() => services().find(({name}) => name === service_name()));
    // What the user typed for the service's options.
    const [config_values, set_config_values] = createSignal<Record<string, string>>({});
    const config_data = (): Record<string, string> =>
        Object.fromEntries(
            Object.keys(service()?.config ?? {}).map((key) => [key, config_values()[key] ?? ""]),
        );

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Add a new bot"})}
            help_url="/help/add-a-bot-or-integration"
            submit_label={$t({defaultMessage: "Add"})}
            submit_disabled={
                email_not_configured(state) ||
                full_name().trim() === "" ||
                short_name().trim() === "" ||
                (is_outgoing() && payload_url().trim() === "")
            }
            on_close={props.on_close}
            on_submit={async () => {
                const short = short_name().trim();
                if (!is_valid_bot_short_name(short)) {
                    throw new UserError(invalid_short_name_message());
                }
                await create_bot(account, {
                    bot_type: bot_type(),
                    full_name: full_name().trim(),
                    short_name: short,
                    ...(is_outgoing() && {
                        payload_url: payload_url().trim(),
                        interface_type: Number(interface_type()),
                    }),
                    ...(is_embedded() && {
                        service_name: service_name(),
                        config_data: config_data(),
                    }),
                    avatar: avatar(),
                });
            }}
        >
            <AddEmailBanner on_leave={props.on_close} />
            <fieldset class="settings-bot-form" disabled={email_not_configured(state)}>
                <SettingsField
                    label={$t({defaultMessage: "Bot type"})}
                    for_id={ids.type}
                    help_url="/help/bots-overview#bot-type"
                >
                    <SettingsSelect
                        id={ids.type}
                        value={String(bot_type())}
                        options={props.bot_types.map((type) => ({
                            value: String(type),
                            label: bot_type_label(type),
                        }))}
                        on_change={(value) => {
                            set_bot_type(Number(value));
                        }}
                    />
                </SettingsField>
                <Show when={is_embedded()}>
                    <SettingsField label={$t({defaultMessage: "Bot"})} for_id={ids.service}>
                        <SettingsSelect
                            id={ids.service}
                            value={service_name()}
                            options={services().map(({name}) => ({value: name, label: name}))}
                            on_change={(name) => {
                                set_service_name(name);
                                set_config_values({});
                            }}
                        />
                    </SettingsField>
                </Show>
                <SettingsField label={$t({defaultMessage: "Name"})} for_id={ids.name}>
                    <SettingsTextInput
                        id={ids.name}
                        value={full_name()}
                        maxlength={100}
                        placeholder={$t({defaultMessage: "Cookie Bot"})}
                        on_input={set_full_name}
                    />
                </SettingsField>
                <SettingsField
                    label={$t({defaultMessage: "Bot email (a-z, 0-9, and dashes only)"})}
                    for_id={ids.short_name}
                >
                    <ShortNameInput
                        id={ids.short_name}
                        value={short_name()}
                        on_input={set_short_name}
                    />
                </SettingsField>
                <Show when={is_outgoing()}>
                    <SettingsField
                        label={$t({defaultMessage: "Endpoint URL"})}
                        for_id={ids.payload_url}
                    >
                        <SettingsTextInput
                            id={ids.payload_url}
                            type="url"
                            value={payload_url()}
                            maxlength={2083}
                            placeholder="https://hostname.example.com"
                            on_input={set_payload_url}
                        />
                    </SettingsField>
                    <SettingsField
                        label={$t({defaultMessage: "Webhook format"})}
                        for_id={ids.interface_type}
                    >
                        <SettingsSelect
                            id={ids.interface_type}
                            value={interface_type()}
                            options={[
                                {value: "1", label: "Zulip"},
                                {value: "2", label: $t({defaultMessage: "Slack-compatible"})},
                            ]}
                            on_change={set_interface_type}
                        />
                    </SettingsField>
                </Show>
                <Show when={is_embedded()}>
                    <For each={Object.entries(service()?.config ?? {})}>
                        {([key, example]) => {
                            const id = createUniqueId();
                            return (
                                <SettingsField label={key} for_id={id}>
                                    <SettingsTextInput
                                        id={id}
                                        value={config_values()[key] ?? ""}
                                        maxlength={1000}
                                        placeholder={example}
                                        on_input={(value) => {
                                            set_config_values({...config_values(), [key]: value});
                                        }}
                                    />
                                </SettingsField>
                            );
                        }}
                    </For>
                </Show>
                <SettingsField label={$t({defaultMessage: "Avatar"})}>
                    <div class="settings-avatar-optional">
                        <AvatarPicker
                            file={avatar()}
                            on_change={set_avatar}
                            upload_label={$t({defaultMessage: "Upload avatar"})}
                        />
                        <span class="settings-field-hint">
                            {$t({defaultMessage: "(Optional)"})}
                        </span>
                    </div>
                </SettingsField>
            </fieldset>
        </SettingsDialog>
    );
}
