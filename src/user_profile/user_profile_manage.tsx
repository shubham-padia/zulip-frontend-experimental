// The user profile's tab to manage a user or bot: the name, the
// role, and deactivating or reactivating them; for a user also the
// custom profile fields, and for a bot its email, owner, service,
// avatar, zuliprc and API key; as zulip/zulip's
// admin_human_form.hbs, edit_bot_form.hbs, user_deactivation_ui.ts
// and user_profile.ts's show_edit_user_info_modal and
// show_edit_bot_info_modal (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {error_text} from "../api/error_text.ts";
import type {ProfileDataChange, UserChange} from "../api/user_profile.ts";
import {Button} from "../controls/button.tsx";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {DownloadIcon} from "../icons.tsx";
import type {BotChanges} from "../settings/api/bots.ts";
import {EMBEDDED_BOT_TYPE, OUTGOING_WEBHOOK_BOT_TYPE, update_bot} from "../settings/api/bots.ts";
import {SettingsCopyButton} from "../settings/controls/settings_copy_button.tsx";
import {SettingsDropdown} from "../settings/controls/settings_dropdown.tsx";
import {SettingsIconButton} from "../settings/controls/settings_icon_button.tsx";
import {IntegrationUrlDialog} from "../settings/integration_url_dialog.tsx";
import {
    ApiKeyDialog,
    AvatarPicker,
    DeactivateBotDialog,
    ReactivateBotDialog,
    ShortNameInput,
    bot_short_name_feature_level,
    bot_zuliprc,
    download_zuliprc,
    fetch_api_key,
} from "../settings/sections/bot_dialogs.tsx";
import {
    bot_short_name,
    bot_type_label,
    can_generate_integration_url,
    embedded_bot_config,
    is_valid_bot_short_name,
    outgoing_webhook_service,
} from "../settings/sections/bots_data.ts";
import type {ProfileField} from "../settings/sections/profile_field_data.ts";
import {
    USER,
    parse_user_ids,
    read_profile_fields,
} from "../settings/sections/profile_field_data.ts";
import {ProfileFieldInput} from "../settings/sections/profile_field_input.tsx";
import {DeactivateUserDialog, ReactivateUserDialog} from "../settings/sections/user_dialogs.tsx";
import type {SelectOption} from "../settings/settings_controls.tsx";
import {
    SettingsField,
    SettingsSelect,
    SettingsTextInput,
    error_message,
} from "../settings/settings_controls.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {is_only_owner, is_organization_admin, is_organization_owner} from "../state/permissions.ts";
import type {AppState, User} from "../state/types.ts";
import {ROLE_OWNER, role_name, role_values} from "../user_roles.ts";

// The web app's people.MAX_USER_NAME_LENGTH; the server checks it.
const MAX_USER_NAME_LENGTH = 100;
// How long "Saved" shows, as the web app's ui_report.success.
const SAVED_MS = 1200;

// The changes to send: only what differs from the server's values.
function user_changes(user: User, full_name: string, role: number): UserChange {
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
function profile_data_changes(
    user: User,
    fields: ProfileField[],
    edited: Record<number, string>,
): ProfileDataChange[] {
    return fields.flatMap(({id, type}) => {
        const value = edited[id];
        if (value === undefined || value === (user.profile_data[id]?.value ?? "")) {
            return [];
        }
        return {id, value: type === USER ? parse_user_ids(value) : value};
    });
}

// A bot's fields beyond a user's, as the web app's edit_bot_form.hbs.
type BotFields = {
    short_name: string;
    owner_id: number | null;
    payload_url: string;
    interface_type: number;
    config_data: Record<string, string>;
};

function bot_fields(state: AppState, bot: User): BotFields {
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

// Asks before deactivating or reactivating.
function ChangeActiveDialog(props: {user: User; on_close: () => void}): JSX.Element {
    return (
        <Switch>
            <Match when={props.user.is_bot && props.user.is_active}>
                <DeactivateBotDialog bot={props.user} on_close={props.on_close} />
            </Match>
            <Match when={props.user.is_bot}>
                <ReactivateBotDialog bot={props.user} on_close={props.on_close} />
            </Match>
            <Match when={props.user.is_active}>
                <DeactivateUserDialog user_id={props.user.user_id} on_close={props.on_close} />
            </Match>
            <Match when={true}>
                <ReactivateUserDialog user_id={props.user.user_id} on_close={props.on_close} />
            </Match>
        </Switch>
    );
}

export function UserProfileManage(props: {user: User; on_cancel: () => void}): JSX.Element {
    const {state, actions, account} = use_app();
    const user = (): User => props.user;
    const is_me = (): boolean => user().user_id === state.current_user_id;
    const [full_name, set_full_name] = create_form_value(() => user().full_name);
    const [role, set_role] = create_form_value(() => user().role);
    const profile_fields = createMemo(() => read_profile_fields(state.settings_data));
    const [edited_fields, set_edited_fields] = createSignal<Record<number, string>>({});
    const server_bot = createMemo(() => bot_fields(state, user()));
    const [short_name, set_short_name] = create_form_value(() => server_bot().short_name);
    const [owner_id, set_owner_id] = create_form_value(() => server_bot().owner_id);
    const [payload_url, set_payload_url] = create_form_value(() => server_bot().payload_url);
    const [interface_type, set_interface_type] = create_form_value(
        () => server_bot().interface_type,
    );
    const [config_data, set_config_data] = create_form_value(() => server_bot().config_data);
    const [avatar, set_avatar] = createSignal<File | undefined>(undefined);
    // The bot's API key, for the open dialog to generate a URL.
    const [integration_api_key, set_integration_api_key] = createSignal<string>();
    const [show_api_key, set_show_api_key] = createSignal(false);
    const feature_level = (): number =>
        read_setting(state.settings_data, "zulip_feature_level", z.number()) ?? 0;
    const is_outgoing = (): boolean => user().bot_type === OUTGOING_WEBHOOK_BOT_TYPE;
    const is_bot_owner = (): boolean => user().bot_owner_id === state.current_user_id;
    // Active humans, and the current owner even if deactivated, as
    // the web app's owner dropdown.
    const owner_options = createMemo(() =>
        Object.values(state.users)
            .filter(
                (candidate) =>
                    (!candidate.is_bot && candidate.is_active) ||
                    candidate.user_id === user().bot_owner_id,
            )
            .toSorted((a, b) => a.full_name.localeCompare(b.full_name))
            .map((candidate) => ({value: candidate.user_id, name: candidate.full_name})),
    );
    const [saving, set_saving] = createSignal(false);
    const [saved, set_saved] = createSignal(false);
    const [error, set_error] = createSignal<string>();
    const [changing_active, set_changing_active] = createSignal(false);

    const user_change = createMemo((): UserChange => {
        const change = user_changes(user(), full_name(), role());
        const profile_data = profile_data_changes(user(), profile_fields(), edited_fields());
        return profile_data.length === 0 ? change : {...change, profile_data};
    });
    const bot_change = createMemo(() =>
        bot_changes(
            state,
            user(),
            user_changes(user(), full_name(), role()),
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
    const can_save = (): boolean =>
        !saving() &&
        full_name().trim() !== "" &&
        Object.keys(user().is_bot ? bot_change() : user_change()).length > 0;

    const is_owner = (): boolean => is_organization_owner(state);
    const only_owner = createMemo(() => is_only_owner(state, user().user_id));
    // As disable_user_role_dropdown_if_needed, and for bots,
    // show_edit_bot_info_modal's disable_role_dropdown.
    const role_disabled = (): boolean =>
        only_owner() ||
        (user().role === ROLE_OWNER && !is_owner()) ||
        (user().is_bot && !is_organization_admin(state));
    const role_options = (): SelectOption[] =>
        role_values
            .filter((value) => value !== ROLE_OWNER || is_owner() || role() === ROLE_OWNER)
            .map((value) => ({value: String(value), label: role_name(value)}));
    // Administrators who are not owners may not deactivate owners.
    // Bot owners may deactivate their bots; only administrators
    // reactivate users.
    const show_active_button = (): boolean =>
        !is_me() &&
        (user().role !== ROLE_OWNER || is_owner()) &&
        (user().is_active || (is_organization_admin(state) && !user().is_deleted));

    const name_id = createUniqueId();
    const email_id = createUniqueId();
    const user_id_id = createUniqueId();
    const role_id = createUniqueId();
    const type_id = createUniqueId();
    const owner_id_id = createUniqueId();
    const payload_url_id = createUniqueId();
    const interface_id = createUniqueId();

    async function open_integration_url_dialog(): Promise<void> {
        set_error(undefined);
        try {
            set_integration_api_key(await fetch_api_key(state, account, user().user_id));
        } catch (request_error) {
            set_error(error_text(request_error));
        }
    }

    async function save(): Promise<void> {
        set_saving(true);
        set_error(undefined);
        try {
            if (user().is_bot) {
                const current = bot_change();
                if (
                    current.short_name !== undefined &&
                    !is_valid_bot_short_name(current.short_name)
                ) {
                    set_error(
                        $t({
                            defaultMessage:
                                "Please only use characters that are valid in an email address",
                        }),
                    );
                    return;
                }
                await update_bot(account, user().user_id, current);
                set_avatar(undefined);
            } else {
                await actions.update_user(user().user_id, user_change());
            }
            set_saved(true);
            setTimeout(() => {
                set_saved(false);
            }, SAVED_MS);
        } catch (request_error) {
            set_error($t({defaultMessage: "Failed: {error}"}, {error: error_text(request_error)}));
        } finally {
            set_saving(false);
        }
    }

    return (
        <>
            <form
                class="user-profile-manage"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (can_save()) {
                        void save();
                    }
                }}
            >
                <div class="user-profile-manage-fields">
                    <Show when={error()}>
                        {(text) => (
                            <p class="user-profile-notice user-profile-notice-error" role="alert">
                                {text()}
                            </p>
                        )}
                    </Show>
                    <SettingsField label={$t({defaultMessage: "Name"})} for_id={name_id}>
                        <SettingsTextInput
                            id={name_id}
                            value={full_name()}
                            autocomplete="off"
                            maxlength={MAX_USER_NAME_LENGTH}
                            on_input={set_full_name}
                        />
                    </SettingsField>
                    <Show when={user().is_bot}>
                        <SettingsField
                            label={$t({defaultMessage: "Bot email (a-z, 0-9, and dashes only)"})}
                            for_id={email_id}
                            help_url="/help/bots-overview"
                        >
                            <ShortNameInput
                                id={email_id}
                                value={short_name()}
                                disabled={feature_level() < bot_short_name_feature_level}
                                on_input={set_short_name}
                            />
                            <p class="settings-field-description user-profile-manage-hint">
                                {$t({
                                    defaultMessage:
                                        "Integrations will need to be updated to use the new email address.",
                                })}
                            </p>
                        </SettingsField>
                    </Show>
                    <Show when={!user().is_bot && user().delivery_email}>
                        {(email) => (
                            <SettingsField label={$t({defaultMessage: "Email"})} for_id={email_id}>
                                <SettingsTextInput id={email_id} value={email()} readonly />
                            </SettingsField>
                        )}
                    </Show>
                    <SettingsField label={$t({defaultMessage: "User ID"})} for_id={user_id_id}>
                        <SettingsTextInput
                            id={user_id_id}
                            value={String(user().user_id)}
                            readonly
                        />
                    </SettingsField>
                    <SettingsField
                        label={
                            user().is_bot
                                ? $t({defaultMessage: "Bot role"})
                                : $t({defaultMessage: "User role"})
                        }
                        for_id={role_id}
                        help_url="/help/user-roles"
                    >
                        <SettingsSelect
                            id={role_id}
                            value={String(role())}
                            options={role_options()}
                            disabled={role_disabled()}
                            on_change={(value) => {
                                set_role(Number(value));
                            }}
                        />
                        <Show when={only_owner()}>
                            <p class="settings-field-description user-profile-manage-hint">
                                {$t({
                                    defaultMessage:
                                        "Because you are the only organization owner, you cannot change your role.",
                                })}
                            </p>
                        </Show>
                    </SettingsField>
                    <Show
                        when={user().is_bot}
                        fallback={
                            <For each={profile_fields()}>
                                {(field) => (
                                    <ProfileFieldInput
                                        field={field}
                                        value={
                                            edited_fields()[field.id] ??
                                            user().profile_data[field.id]?.value ??
                                            ""
                                        }
                                        disabled={false}
                                        on_change={(value) => {
                                            set_edited_fields((all) => ({
                                                ...all,
                                                [field.id]: value,
                                            }));
                                        }}
                                    />
                                )}
                            </For>
                        }
                    >
                        <SettingsField label={$t({defaultMessage: "Bot type"})} for_id={type_id}>
                            <SettingsTextInput
                                id={type_id}
                                value={bot_type_label(user().bot_type)}
                                readonly
                            />
                        </SettingsField>
                        <SettingsField
                            label={$t({defaultMessage: "Bot owner"})}
                            for_id={owner_id_id}
                        >
                            <SettingsDropdown
                                id={owner_id_id}
                                value={owner_id() ?? undefined}
                                options={owner_options()}
                                disabled={!is_organization_admin(state)}
                                text_if_value_not_in_options={$t({defaultMessage: "No owner"})}
                                on_change={set_owner_id}
                            />
                        </SettingsField>
                        <Show when={is_outgoing()}>
                            <SettingsField
                                label={$t({defaultMessage: "Endpoint URL"})}
                                for_id={payload_url_id}
                            >
                                <SettingsTextInput
                                    id={payload_url_id}
                                    type="url"
                                    maxlength={2083}
                                    value={payload_url()}
                                    on_input={set_payload_url}
                                />
                            </SettingsField>
                            <SettingsField
                                label={$t({defaultMessage: "Webhook format"})}
                                for_id={interface_id}
                            >
                                <SettingsSelect
                                    id={interface_id}
                                    value={String(interface_type())}
                                    options={[
                                        {value: "1", label: "Zulip"},
                                        {
                                            value: "2",
                                            label: $t({defaultMessage: "Slack-compatible"}),
                                        },
                                    ]}
                                    on_change={(value) => {
                                        set_interface_type(Number(value));
                                    }}
                                />
                            </SettingsField>
                        </Show>
                        <Show when={user().bot_type === EMBEDDED_BOT_TYPE}>
                            <For each={Object.keys(server_bot().config_data)}>
                                {(key) => {
                                    const id = createUniqueId();
                                    return (
                                        <SettingsField label={key} for_id={id}>
                                            <SettingsTextInput
                                                id={id}
                                                value={config_data()[key] ?? ""}
                                                on_input={(value) => {
                                                    set_config_data({
                                                        ...config_data(),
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
                                file={avatar()}
                                on_change={set_avatar}
                                upload_label={$t({defaultMessage: "Change avatar"})}
                                current_url={user().avatar_url ?? `/avatar/${user().user_id}`}
                            />
                        </SettingsField>
                        <Show when={can_generate_integration_url(state, user())}>
                            <div class="user-profile-manage-bot-buttons">
                                <Button
                                    variant="secondary"
                                    onClick={() => {
                                        void open_integration_url_dialog();
                                    }}
                                >
                                    {$t({defaultMessage: "Generate URL for an integration"})}
                                </Button>
                            </div>
                        </Show>
                        <Show when={user().is_active && is_bot_owner()}>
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
                                                set_error(undefined);
                                                try {
                                                    await download_zuliprc(state, account, user());
                                                } catch (request_error) {
                                                    set_error(error_message(request_error));
                                                }
                                            })();
                                        }}
                                    />
                                    <SettingsCopyButton
                                        label={$t({defaultMessage: "Copy zuliprc"})}
                                        text={async () => bot_zuliprc(state, account, user())}
                                        on_error={set_error}
                                    />
                                    <Button
                                        variant="secondary"
                                        onClick={() => {
                                            set_show_api_key(true);
                                        }}
                                    >
                                        {$t({defaultMessage: "API key"})}
                                    </Button>
                                </div>
                            </SettingsField>
                        </Show>
                    </Show>
                    <Show when={show_active_button()}>
                        <div
                            class={{
                                "user-profile-manage-active": true,
                                "user-profile-manage-danger-zone": user().is_active,
                            }}
                        >
                            <Show when={user().is_active}>
                                <h3 class="user-profile-manage-danger-title">
                                    {$t({defaultMessage: "Danger zone"})}
                                </h3>
                            </Show>
                            <Button
                                variant="secondary"
                                class={
                                    user().is_active
                                        ? "user-profile-deactivate"
                                        : "user-profile-reactivate"
                                }
                                disabled={only_owner()}
                                onClick={() => {
                                    set_changing_active(true);
                                }}
                            >
                                {user().is_bot
                                    ? user().is_active
                                        ? $t({defaultMessage: "Deactivate bot"})
                                        : $t({defaultMessage: "Reactivate bot"})
                                    : user().is_active
                                      ? $t({defaultMessage: "Deactivate user"})
                                      : $t({defaultMessage: "Reactivate user"})}
                            </Button>
                        </div>
                    </Show>
                </div>
                <footer class="user-profile-manage-footer">
                    <Show when={saved()}>
                        <span class="user-profile-saved" role="status">
                            {$t({defaultMessage: "Saved"})}
                        </span>
                    </Show>
                    <Button
                        variant="quiet"
                        disabled={saving()}
                        onClick={() => {
                            props.on_cancel();
                        }}
                    >
                        {$t({defaultMessage: "Cancel"})}
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={!can_save()}
                        aria-busy={saving() ? "true" : undefined}
                    >
                        {$t({defaultMessage: "Save changes"})}
                    </Button>
                </footer>
            </form>
            <Show when={changing_active()}>
                <ChangeActiveDialog
                    user={user()}
                    on_close={() => {
                        set_changing_active(false);
                    }}
                />
            </Show>
            <Show when={integration_api_key()}>
                {(api_key) => (
                    <IntegrationUrlDialog
                        api_key={api_key()}
                        on_close={() => {
                            set_integration_api_key(undefined);
                        }}
                    />
                )}
            </Show>
            <Show when={show_api_key()}>
                <ApiKeyDialog
                    bot={user()}
                    on_close={() => {
                        set_show_api_key(false);
                    }}
                />
            </Show>
        </>
    );
}
