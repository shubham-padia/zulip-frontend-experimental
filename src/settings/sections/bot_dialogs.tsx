// The dialogs of the bots section, as zulip/zulip's
// web/src/settings_bots.ts, user_profile.ts (the "Manage bot" tab),
// bot_helper.ts and user_deactivation_ui.ts (Apache-2.0): adding a
// bot, managing one, its API key, and confirming its deactivation or
// reactivation.

import "./personal_lists.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, createUniqueId, onCleanup} from "solid-js";
import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {$t} from "../../i18n.ts";
import {user_role_label} from "../../layout/personal_menu.tsx";
import {use_app} from "../../state/app_context.ts";
import type {AppState, User} from "../../state/types.ts";
import type {BotChanges} from "../api/bots.ts";
import {
    OUTGOING_WEBHOOK_BOT_TYPE,
    create_bot,
    deactivate_bot,
    get_bot_api_key,
    reactivate_user,
    regenerate_bot_api_key,
    update_bot,
} from "../api/bots.ts";
import {DialogError, SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsDropdown} from "../controls/settings_dropdown.tsx";
import {SettingsIconButton} from "../controls/settings_list.tsx";
import {$t_jsx} from "../controls/t_jsx.tsx";
import {
    HelpLink,
    SettingsBanner,
    SettingsButton,
    SettingsField,
    SettingsSelect,
    SettingsTextInput,
    error_message,
} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";
import {is_organization_admin, is_organization_owner} from "../settings_permissions.ts";

import {
    bot_short_name,
    bot_type_label,
    is_valid_bot_short_name,
    outgoing_webhook_service,
    realm_bot,
    zuliprc_content,
} from "./bots_data.ts";
import {
    CheckIcon,
    CopyIcon,
    DownloadIcon,
    RefreshIcon,
    UploadIcon,
} from "./personal_list_icons.tsx";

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

// The avatar picker of the bot forms: a file input behind an upload
// button, with a preview of the chosen image.
export function AvatarPicker(props: {
    file: File | undefined;
    on_change: (file: File | undefined) => void;
    upload_label: string;
    current_url?: string;
}): JSX.Element {
    let input: HTMLInputElement | undefined;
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
                accept="image/*"
                aria-label={props.upload_label}
                onChange={(event) => {
                    props.on_change(event.currentTarget.files?.[0]);
                }}
            />
            <SettingsButton
                variant="neutral"
                icon={<UploadIcon class="settings-button-icon" />}
                on_click={() => {
                    input?.click();
                }}
            >
                {props.upload_label}
            </SettingsButton>
            <Show when={props.file !== undefined}>
                <SettingsButton
                    variant="danger"
                    on_click={() => {
                        if (input !== undefined) {
                            input.value = "";
                        }
                        props.on_change(undefined);
                    }}
                >
                    {$t({defaultMessage: "Clear avatar"})}
                </SettingsButton>
            </Show>
        </div>
    );
}

export function AddBotDialog(props: {
    bot_types: readonly number[];
    on_close: () => void;
}): JSX.Element {
    const {account} = use_app();
    const ids = {
        type: createUniqueId(),
        name: createUniqueId(),
        short_name: createUniqueId(),
        payload_url: createUniqueId(),
        interface_type: createUniqueId(),
    };
    // As the web app, an incoming webhook is chosen at first, when
    // the user may create one.
    const [bot_type, set_bot_type] = createSignal(
        props.bot_types.includes(2) ? 2 : (props.bot_types[0] ?? 2),
    );
    const [full_name, set_full_name] = createSignal("");
    const [short_name, set_short_name] = createSignal("");
    const [payload_url, set_payload_url] = createSignal("");
    const [interface_type, set_interface_type] = createSignal("1");
    const [avatar, set_avatar] = createSignal<File | undefined>(undefined);
    const is_outgoing = (): boolean => bot_type() === OUTGOING_WEBHOOK_BOT_TYPE;

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Add a new bot"})}
            help_url="/help/add-a-bot-or-integration"
            submit_label={$t({defaultMessage: "Add"})}
            submit_disabled={
                full_name().trim() === "" ||
                short_name().trim() === "" ||
                (is_outgoing() && payload_url().trim() === "")
            }
            on_close={props.on_close}
            on_submit={async () => {
                const short = short_name().trim();
                if (!is_valid_bot_short_name(short)) {
                    throw new DialogError(invalid_short_name_message());
                }
                await create_bot(account, {
                    bot_type: bot_type(),
                    full_name: full_name().trim(),
                    short_name: short,
                    ...(is_outgoing() && {
                        payload_url: payload_url().trim(),
                        interface_type: Number(interface_type()),
                    }),
                    avatar: avatar(),
                });
            }}
        >
            <div class="settings-bot-form">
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
            </div>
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

function download_text(file_name: string, content: string): void {
    const link = document.createElement("a");
    link.href = `data:application/octet-stream;charset=utf-8,${encodeURIComponent(content)}`;
    link.download = file_name;
    link.click();
}

export async function bot_zuliprc(state: AppState, account: Account, bot: User): Promise<string> {
    const api_key = await fetch_api_key(state, account, bot.user_id);
    return zuliprc_content({
        email: bot.email,
        api_key,
        site: read_setting(state.settings_data, "realm_url", z.string()) ?? window.location.origin,
        token:
            bot.bot_type === OUTGOING_WEBHOOK_BOT_TYPE
                ? outgoing_webhook_service(state, bot.user_id)?.token
                : undefined,
    });
}

export async function download_zuliprc(
    state: AppState,
    account: Account,
    bot: User,
): Promise<void> {
    download_text("zuliprc", await bot_zuliprc(state, account, bot));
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
            class="settings-icon-button-success"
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
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    void (async () => {
        try {
            set_api_key(await fetch_api_key(state, account, props.bot.user_id));
        } catch (error) {
            set_failure(error_message(error));
        }
    })();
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
                <div class="settings-api-key-row">
                    <input
                        id={id}
                        type="text"
                        class="settings-text-input settings-api-key-input"
                        value={api_key() ?? ""}
                        readonly
                    />
                    <SettingsIconButton
                        label={$t({defaultMessage: "Generate new API key"})}
                        icon={RefreshIcon}
                        class="settings-icon-button-brand"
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
                <SettingsBanner variant="warning">
                    <div class="settings-banner-with-buttons">
                        <span>
                            {$t({
                                defaultMessage:
                                    "This invalidates the current API key. Integrations using the old key will stop working.",
                            })}
                        </span>
                        <span class="settings-banner-buttons">
                            <SettingsButton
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
                        </span>
                    </div>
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

// The role options of a bot: owners only for an owner, as the web
// app hides that option from others.
function role_options(state: AppState): {value: string; label: string}[] {
    const roles = [100, 200, 300, 400, 600].filter(
        (role) => role !== 100 || is_organization_owner(state),
    );
    return roles.map((role) => ({value: String(role), label: user_role_label(role)}));
}

// As user_profile.show_edit_bot_info_modal: the bot's name, email,
// role, owner, service and avatar, saved together; and its zuliprc,
// API key, and deactivation.
export function ManageBotDialog(props: {
    bot: User;
    on_close: () => void;
    on_deactivate: () => void;
    on_reactivate: () => void;
    on_show_api_key: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const ids = {
        name: createUniqueId(),
        short_name: createUniqueId(),
        user_id: createUniqueId(),
        role: createUniqueId(),
        type: createUniqueId(),
        owner: createUniqueId(),
        payload_url: createUniqueId(),
        interface: createUniqueId(),
    };
    const bot = (): User => state.users[props.bot.user_id] ?? props.bot;
    const service = ():
        {base_url?: string | undefined; interface?: number | undefined} | undefined =>
        outgoing_webhook_service(state, props.bot.user_id);
    const is_outgoing = (): boolean => props.bot.bot_type === OUTGOING_WEBHOOK_BOT_TYPE;
    const feature_level = read_setting(state.settings_data, "zulip_feature_level", z.number()) ?? 0;
    const can_change_short_name = feature_level >= bot_short_name_feature_level;
    const is_admin = is_organization_admin(state);
    const is_bot_owner = (): boolean => bot().bot_owner_id === state.current_user_id;
    const initial = {
        full_name: props.bot.full_name,
        short_name: bot_short_name(props.bot.email),
        role: String(props.bot.role),
        owner: String(props.bot.bot_owner_id ?? ""),
        payload_url: service()?.base_url ?? "",
        interface: String(service()?.interface ?? 1),
    };
    const [full_name, set_full_name] = createSignal(initial.full_name);
    const [short_name, set_short_name] = createSignal(initial.short_name);
    const [role, set_role] = createSignal(initial.role);
    const [owner, set_owner] = createSignal(initial.owner);
    const [payload_url, set_payload_url] = createSignal(initial.payload_url);
    const [interface_type, set_interface_type] = createSignal(initial.interface);
    const [avatar, set_avatar] = createSignal<File | undefined>(undefined);
    const [failure, set_failure] = createSignal<string | undefined>(undefined);

    // Active humans, and the current owner, even if deactivated, as
    // the web app's owner dropdown.
    const owner_options = createMemo(() =>
        Object.values(state.users)
            .filter(
                (user) =>
                    (!user.is_bot && user.is_active) || user.user_id === props.bot.bot_owner_id,
            )
            .toSorted((a, b) => a.full_name.localeCompare(b.full_name))
            .map((user) => ({value: String(user.user_id), name: user.full_name})),
    );

    const changes = createMemo((): BotChanges => {
        const result: BotChanges = {};
        if (full_name().trim() !== initial.full_name) {
            result.full_name = full_name().trim();
        }
        if (short_name().trim() !== initial.short_name) {
            result.short_name = short_name().trim();
        }
        if (role() !== initial.role) {
            result.role = Number(role());
        }
        if (owner() !== initial.owner && owner() !== "") {
            result.bot_owner_id = Number(owner());
        }
        if (is_outgoing() && payload_url().trim() !== initial.payload_url) {
            result.service_payload_url = payload_url().trim();
        }
        if (is_outgoing() && interface_type() !== initial.interface) {
            result.service_interface = Number(interface_type());
        }
        const file = avatar();
        if (file !== undefined) {
            result.avatar = file;
        }
        return result;
    });

    return (
        <SettingsDialog
            title={bot().full_name}
            submit_label={$t({defaultMessage: "Save changes"})}
            submit_disabled={Object.keys(changes()).length === 0 || full_name().trim() === ""}
            on_close={props.on_close}
            on_submit={async () => {
                const current = changes();
                if (
                    current.short_name !== undefined &&
                    !is_valid_bot_short_name(current.short_name)
                ) {
                    throw new DialogError(invalid_short_name_message());
                }
                await update_bot(account, props.bot.user_id, current);
            }}
        >
            <div class="settings-bot-form">
                <SettingsField label={$t({defaultMessage: "Name"})} for_id={ids.name}>
                    <SettingsTextInput
                        id={ids.name}
                        value={full_name()}
                        maxlength={100}
                        on_input={set_full_name}
                    />
                </SettingsField>
                <SettingsField
                    label={$t({defaultMessage: "Bot email (a-z, 0-9, and dashes only)"})}
                    for_id={ids.short_name}
                    help_url="/help/bots-overview"
                >
                    <ShortNameInput
                        id={ids.short_name}
                        value={short_name()}
                        disabled={!can_change_short_name}
                        on_input={set_short_name}
                    />
                    <span class="settings-field-hint">
                        {$t({
                            defaultMessage:
                                "Integrations will need to be updated to use the new email address.",
                        })}
                    </span>
                </SettingsField>
                <SettingsField label={$t({defaultMessage: "User ID"})} for_id={ids.user_id}>
                    <input
                        id={ids.user_id}
                        type="text"
                        class="settings-text-input"
                        value={String(props.bot.user_id)}
                        readonly
                    />
                </SettingsField>
                <SettingsField
                    label={$t({defaultMessage: "Role"})}
                    for_id={ids.role}
                    help_url="/help/user-roles"
                >
                    <SettingsSelect
                        id={ids.role}
                        value={role()}
                        options={role_options(state)}
                        disabled={
                            !is_admin || (props.bot.role === 100 && !is_organization_owner(state))
                        }
                        on_change={set_role}
                    />
                </SettingsField>
                <SettingsField label={$t({defaultMessage: "Bot type"})} for_id={ids.type}>
                    <input
                        id={ids.type}
                        type="text"
                        class="settings-text-input"
                        value={bot_type_label(props.bot.bot_type)}
                        readonly
                    />
                </SettingsField>
                <SettingsField label={$t({defaultMessage: "Owner"})} for_id={ids.owner}>
                    <SettingsDropdown
                        id={ids.owner}
                        value={owner()}
                        options={owner_options()}
                        disabled={!is_admin}
                        text_if_value_not_in_options={$t({defaultMessage: "No owner"})}
                        on_change={set_owner}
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
                            on_input={set_payload_url}
                        />
                    </SettingsField>
                    <SettingsField
                        label={$t({defaultMessage: "Webhook format"})}
                        for_id={ids.interface}
                    >
                        <SettingsSelect
                            id={ids.interface}
                            value={interface_type()}
                            options={[
                                {value: "1", label: "Zulip"},
                                {value: "2", label: $t({defaultMessage: "Slack-compatible"})},
                            ]}
                            on_change={set_interface_type}
                        />
                    </SettingsField>
                </Show>
                <SettingsField label={$t({defaultMessage: "Avatar"})}>
                    <AvatarPicker
                        file={avatar()}
                        on_change={set_avatar}
                        upload_label={$t({defaultMessage: "Change avatar"})}
                        current_url={bot().avatar_url ?? `/avatar/${props.bot.user_id}`}
                    />
                </SettingsField>
                <Show when={bot().is_active && is_bot_owner()}>
                    <div class="settings-field">
                        <div class="settings-field-label-row">
                            <span class="settings-field-label">
                                {$t({defaultMessage: "Zuliprc configuration"})}
                            </span>
                            <HelpLink url="/api/api-keys" />
                        </div>
                        <div class="settings-bot-zuliprc-buttons">
                            <SettingsIconButton
                                label={$t({defaultMessage: "Download zuliprc"})}
                                icon={DownloadIcon}
                                class="settings-icon-button-brand"
                                on_click={() => {
                                    void (async () => {
                                        set_failure(undefined);
                                        try {
                                            await download_zuliprc(state, account, bot());
                                        } catch (error) {
                                            set_failure(error_message(error));
                                        }
                                    })();
                                }}
                            />
                            <CopyButton
                                label={$t({defaultMessage: "Copy zuliprc"})}
                                text={async () => bot_zuliprc(state, account, bot())}
                                on_error={set_failure}
                            />
                        </div>
                    </div>
                    <div class="settings-field">
                        <SettingsButton variant="neutral" on_click={props.on_show_api_key}>
                            {$t({defaultMessage: "API key"})}
                        </SettingsButton>
                    </div>
                </Show>
                <div class="settings-field">
                    <Show
                        when={bot().is_active}
                        fallback={
                            <SettingsButton variant="quiet" on_click={props.on_reactivate}>
                                {$t({defaultMessage: "Reactivate bot"})}
                            </SettingsButton>
                        }
                    >
                        <SettingsButton variant="danger" on_click={props.on_deactivate}>
                            {$t({defaultMessage: "Deactivate bot"})}
                        </SettingsButton>
                    </Show>
                </div>
                <Show when={failure()}>
                    {(message) => <SettingsBanner variant="danger">{message()}</SettingsBanner>}
                </Show>
            </div>
        </SettingsDialog>
    );
}
