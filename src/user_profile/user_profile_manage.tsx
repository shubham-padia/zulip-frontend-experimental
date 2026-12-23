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
import type {UserChange} from "../api/user_profile.ts";
import {Button} from "../controls/button.tsx";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {update_bot} from "../settings/api/bots.ts";
import {IntegrationUrlDialog} from "../settings/integration_url_dialog.tsx";
import {
    ApiKeyDialog,
    DeactivateBotDialog,
    ReactivateBotDialog,
    ShortNameInput,
    bot_short_name_feature_level,
    fetch_api_key,
} from "../settings/sections/bot_dialogs.tsx";
import {is_valid_bot_short_name} from "../settings/sections/bots_data.ts";
import {read_profile_fields} from "../settings/sections/profile_field_data.ts";
import {ProfileFieldInput} from "../settings/sections/profile_field_input.tsx";
import {DeactivateUserDialog, ReactivateUserDialog} from "../settings/sections/user_dialogs.tsx";
import type {SelectOption} from "../settings/settings_controls.tsx";
import {SettingsField, SettingsSelect, SettingsTextInput} from "../settings/settings_controls.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {is_only_owner, is_organization_admin, is_organization_owner} from "../state/permissions.ts";
import type {User} from "../state/types.ts";
import {ROLE_OWNER, role_name, role_values} from "../user_roles.ts";

import {create_bot_draft} from "./bot_draft.ts";
import {ManageBotFields} from "./manage_bot_fields.tsx";
import {profile_data_changes, user_changes} from "./manage_changes.ts";

// The web app's people.MAX_USER_NAME_LENGTH; the server checks it.
const MAX_USER_NAME_LENGTH = 100;
// How long "Saved" shows, as the web app's ui_report.success.
const SAVED_MS = 1200;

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
    const bot = create_bot_draft(user, () => user_changes(user(), full_name(), role()));
    // The bot's API key, for the open dialog to generate a URL.
    const [integration_api_key, set_integration_api_key] = createSignal<string>();
    const [show_api_key, set_show_api_key] = createSignal(false);
    const feature_level = (): number =>
        read_setting(state.settings_data, "zulip_feature_level", z.number()) ?? 0;
    const [saving, set_saving] = createSignal(false);
    const [saved, set_saved] = createSignal(false);
    const [error, set_error] = createSignal<string>();
    const [changing_active, set_changing_active] = createSignal(false);

    const user_change = createMemo((): UserChange => {
        const change = user_changes(user(), full_name(), role());
        const profile_data = profile_data_changes(user(), profile_fields(), edited_fields());
        return profile_data.length === 0 ? change : {...change, profile_data};
    });
    const can_save = (): boolean =>
        !saving() &&
        full_name().trim() !== "" &&
        Object.keys(user().is_bot ? bot.changes() : user_change()).length > 0;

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
                const current = bot.changes();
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
                bot.set_avatar(undefined);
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
                                value={bot.short_name()}
                                disabled={feature_level() < bot_short_name_feature_level}
                                on_input={bot.set_short_name}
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
                                ? $t({defaultMessage: "Role"})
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
                        <ManageBotFields
                            bot={user()}
                            draft={bot}
                            on_error={set_error}
                            on_generate_integration_url={() => {
                                void open_integration_url_dialog();
                            }}
                            on_show_api_key={() => {
                                set_show_api_key(true);
                            }}
                        />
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
                        variant="secondary"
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
