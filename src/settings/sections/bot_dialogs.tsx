// The dialogs of the bots section, as zulip/zulip's
// web/src/settings_bots.ts, bot_helper.ts and user_deactivation_ui.ts
// (Apache-2.0): adding a bot, its API key, and confirming its
// deactivation or reactivation; and the parts of the bot forms that
// the profile's Manage bot tab shares.

import "./personal_lists.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    onCleanup,
    onSettled,
} from "solid-js";
import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {UserError, error_text} from "../../api/error_text.ts";
import {reactivate_user} from "../../api/user_profile.ts";
import {AddEmailBanner} from "../../demo_organizations/add_email_banner.tsx";
import {create_form_value} from "../../forms/form_value.ts";
import {$t} from "../../i18n.ts";
import {CheckIcon, CopyIcon, RetryIcon, UploadIcon} from "../../icons.tsx";
import {download_file, text_file_url} from "../../links.ts";
import {use_app} from "../../state/app_context.ts";
import type {AppState, User} from "../../state/types.ts";
import {
    EMBEDDED_BOT_TYPE,
    OUTGOING_WEBHOOK_BOT_TYPE,
    create_bot,
    deactivate_bot,
    get_bot_api_key,
    regenerate_bot_api_key,
} from "../api/bots.ts";
import {
    DEFAULT_MAX_IMAGE_SIZE_MIB,
    SUPPORTED_IMAGE_TYPES,
    image_file_error,
} from "../controls/image_file.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {$t_jsx} from "../controls/t_jsx.tsx";
import {
    SettingsBanner,
    SettingsButton,
    SettingsField,
    SettingsSelect,
    SettingsTextInput,
    error_message,
} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";

import {email_not_configured} from "./account_data.ts";
import type {BotConfig} from "./bots_data.ts";
import {
    bot_type_label,
    botserver_bots,
    botserverrc_content,
    embedded_services,
    is_valid_bot_short_name,
    outgoing_webhook_service,
    realm_bot,
    zuliprc_content,
} from "./bots_data.ts";

// From feature level 447, PATCH /bots/{bot_id} takes a short_name.
export const bot_short_name_feature_level = 447;
// From feature level 463, GET /bots/{bot_id}/api_key gives the key.
const get_bot_api_key_feature_level = 463;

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

// The avatar picker of the bot forms, as build_widget() in the web
// app's upload_widget.ts: a file input behind an upload button, which
// gives way to the chosen image, its name and a button to clear it.
export function AvatarPicker(props: {
    file: File | undefined;
    on_change: (file: File | undefined) => void;
    upload_label: string;
    current_url?: string;
}): JSX.Element {
    let input: HTMLInputElement | undefined;
    const [error, set_error] = createSignal<string | undefined>(undefined);
    const preview = createMemo(() => {
        const file = props.file;
        if (file === undefined) {
            return undefined;
        }
        const url = URL.createObjectURL(file);
        onCleanup(() => {
            URL.revokeObjectURL(url);
        });
        return url;
    });
    const shown = (): string | undefined => preview() ?? props.current_url;
    return (
        <div class="settings-avatar-picker">
            <Show when={shown()}>
                {(url) => <img class="settings-avatar-picker-image" src={url()} alt="" />}
            </Show>
            <input
                ref={(element) => {
                    input = element;
                }}
                type="file"
                class="settings-avatar-picker-input"
                accept={SUPPORTED_IMAGE_TYPES.join(",")}
                aria-label={props.upload_label}
                onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    // So that the same file can be chosen again.
                    event.currentTarget.value = "";
                    if (file === undefined) {
                        return;
                    }
                    const file_error = image_file_error(file, DEFAULT_MAX_IMAGE_SIZE_MIB);
                    set_error(file_error);
                    if (file_error === undefined) {
                        props.on_change(file);
                    }
                }}
            />
            <Show
                when={props.file}
                fallback={
                    <SettingsButton
                        variant="neutral"
                        icon={<UploadIcon class="settings-button-icon" />}
                        on_click={() => {
                            input?.click();
                        }}
                    >
                        {props.upload_label}
                    </SettingsButton>
                }
            >
                {(file) => (
                    <>
                        <span dir="auto" class="settings-avatar-picker-file-name">
                            {file().name}
                        </span>
                        <SettingsButton
                            variant="danger"
                            on_click={() => {
                                props.on_change(undefined);
                            }}
                        >
                            {$t({defaultMessage: "Clear avatar"})}
                        </SettingsButton>
                    </>
                )}
            </Show>
            <Show when={error()}>
                {(message) => (
                    <p class="settings-avatar-picker-error" role="alert">
                        {message()}
                    </p>
                )}
            </Show>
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

// A button that copies text, and shows a check for a moment after.
export function CopyButton(props: {
    label: string;
    text: () => Promise<string>;
    on_error: (message: string) => void;
}): JSX.Element {
    const [copied, set_copied] = createSignal(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => {
        clearTimeout(timer);
    });
    return (
        <SettingsIconButton
            label={copied() ? $t({defaultMessage: "Copied!"}) : props.label}
            icon={copied() ? CheckIcon : CopyIcon}
            intent="success"
            on_click={() => {
                void (async () => {
                    try {
                        await navigator.clipboard.writeText(await props.text());
                        set_copied(true);
                        clearTimeout(timer);
                        timer = setTimeout(() => {
                            set_copied(false);
                        }, 1500);
                    } catch (error) {
                        props.on_error(error_message(error));
                    }
                })();
            }}
        />
    );
}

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
                        class="settings-text-input settings-api-key-input"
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
                    <CopyButton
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

export function DeactivateBotDialog(props: {bot: User; on_close: () => void}): JSX.Element {
    const {account} = use_app();
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Deactivate {name}?"}, {name: props.bot.full_name})}
            help_url="/help/deactivate-or-reactivate-a-bot"
            submit_label={$t({defaultMessage: "Deactivate"})}
            submit_variant="danger"
            on_close={props.on_close}
            on_submit={async () => deactivate_bot(account, props.bot.user_id)}
        >
            <p class="settings-dialog-text">
                {$t({
                    defaultMessage:
                        "A deactivated bot cannot send messages, access data, or take any other action.",
                })}
            </p>
        </SettingsDialog>
    );
}

// As user_deactivation_ui.confirm_reactivation, for a bot.
export function ReactivateBotDialog(props: {bot: User; on_close: () => void}): JSX.Element {
    const {state, account} = use_app();
    const owner = (): User | undefined =>
        props.bot.bot_owner_id === null ? undefined : state.users[props.bot.bot_owner_id];
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Reactivate {name}"}, {name: props.bot.full_name})}
            help_url="/help/deactivate-or-reactivate-a-user#reactivating-a-user"
            submit_label={$t({defaultMessage: "Confirm"})}
            on_close={props.on_close}
            on_submit={async () => reactivate_user(account, props.bot.user_id)}
        >
            <p class="settings-dialog-text">
                {$t_jsx(
                    {
                        defaultMessage:
                            "<z-user></z-user> will have the same properties as it did prior to deactivation, including role, owner and channel subscriptions.",
                    },
                    {"z-user": () => <strong>{props.bot.full_name}</strong>},
                )}
            </p>
            <Show when={owner()?.is_active === false && owner()}>
                {(deactivated_owner) => (
                    <p class="settings-dialog-text">
                        {$t_jsx(
                            {
                                defaultMessage:
                                    "Because the original owner of this bot <z-bot-owner></z-bot-owner> is deactivated, you will become the owner for this bot.",
                            },
                            {"z-bot-owner": () => <strong>{deactivated_owner().full_name}</strong>},
                        )}{" "}
                        {$t({
                            defaultMessage:
                                "The bot's API key will be regenerated, so any integrations using it will need to be updated with the new key.",
                        })}
                    </p>
                )}
            </Show>
        </SettingsDialog>
    );
}
