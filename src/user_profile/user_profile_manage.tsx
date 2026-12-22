// The user profile's tab to manage a user or bot: the name, the
// role, and deactivating or reactivating them; for a user also the
// custom profile fields, and for a bot its email, owner, service,
// avatar, zuliprc and API key; as zulip/zulip's
// admin_human_form.hbs, edit_bot_form.hbs, user_deactivation_ui.ts
// and user_profile.ts's show_edit_user_info_modal and
// show_edit_bot_info_modal (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {error_text} from "../api/error_text.ts";
import type {ProfileDataChange, UserChange} from "../api/user_profile.ts";
import {Button} from "../controls/button.tsx";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {DownloadIcon} from "../icons.tsx";
import type {BotChanges} from "../settings/api/bots.ts";
import {EMBEDDED_BOT_TYPE, OUTGOING_WEBHOOK_BOT_TYPE, update_bot} from "../settings/api/bots.ts";
import {SettingsDropdown} from "../settings/controls/settings_dropdown.tsx";
import {SettingsIconButton} from "../settings/controls/settings_icon_button.tsx";
import {
    ApiKeyDialog,
    AvatarPicker,
    CopyButton,
    ShortNameInput,
    bot_short_name_feature_level,
    bot_zuliprc,
    download_zuliprc,
} from "../settings/sections/bot_dialogs.tsx";
import {
    bot_short_name,
    bot_type_label,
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
import {HelpLink, error_message} from "../settings/settings_controls.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {is_only_owner, is_organization_admin, is_organization_owner} from "../state/permissions.ts";
import type {AppState, User} from "../state/types.ts";
import {ROLE_OWNER, role_name, role_values} from "../user_roles.ts";

import {reactivation_text} from "./user_profile_data.ts";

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

// Asks before deactivating or reactivating, in place of the web
// app's confirmation dialogs.
function ActiveConfirm(props: {
    user: User;
    on_cancel: () => void;
    on_done: () => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const [pending, set_pending] = createSignal(false);
    const [error, set_error] = createSignal<string>();
    const deactivating = (): boolean => props.user.is_active;
    const message = (): string => {
        const name = props.user.full_name;
        if (deactivating()) {
            return props.user.is_bot
                ? $t({
                      defaultMessage:
                          "A deactivated bot cannot send messages, access data, or take any other action.",
                  })
                : $t(
                      {
                          defaultMessage:
                              "When you deactivate {name}, they will be immediately logged out. Their password will be cleared from our systems, and any bots they maintain will be disabled.",
                      },
                      {name},
                  );
        }
        return reactivation_text(state, props.user);
    };
    return (
        <div class="user-profile-confirm" role="group" aria-label={message()}>
            <p class="user-profile-confirm-title">
                {deactivating()
                    ? $t({defaultMessage: "Deactivate {name}?"}, {name: props.user.full_name})
                    : $t({defaultMessage: "Reactivate {name}"}, {name: props.user.full_name})}
            </p>
            <p class="user-profile-confirm-text">{message()}</p>
            <Show when={error()}>
                {(text) => (
                    <p class="user-profile-notice user-profile-notice-error" role="alert">
                        {text()}
                    </p>
                )}
            </Show>
            <div class="user-profile-confirm-buttons">
                <Button
                    variant="secondary"
                    disabled={pending()}
                    onClick={() => {
                        props.on_cancel();
                    }}
                >
                    {$t({defaultMessage: "Cancel"})}
                </Button>
                <Button
                    variant={deactivating() ? "danger" : "primary"}
                    disabled={pending()}
                    aria-busy={pending() ? "true" : undefined}
                    onClick={() => {
                        set_pending(true);
                        set_error(undefined);
                        void (async () => {
                            try {
                                await (deactivating()
                                    ? actions.deactivate_user(props.user.user_id)
                                    : actions.reactivate_user(props.user.user_id));
                                props.on_done();
                            } catch (request_error) {
                                set_error(error_text(request_error));
                            } finally {
                                set_pending(false);
                            }
                        })();
                    }}
                >
                    {deactivating()
                        ? $t({defaultMessage: "Deactivate"})
                        : $t({defaultMessage: "Confirm"})}
                </Button>
            </div>
        </div>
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
    const [confirming, set_confirming] = createSignal(false);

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
    const role_options = (): number[] =>
        role_values.filter((value) => value !== ROLE_OWNER || is_owner() || role() === ROLE_OWNER);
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
                    <div class="user-profile-manage-field">
                        <label class="user-profile-manage-label" for={name_id}>
                            {$t({defaultMessage: "Name"})}
                        </label>
                        <input
                            id={name_id}
                            type="text"
                            class="user-profile-input"
                            autocomplete="off"
                            maxlength={MAX_USER_NAME_LENGTH}
                            value={full_name()}
                            aria-invalid={full_name().trim() === "" ? "true" : undefined}
                            onInput={(event) => {
                                set_full_name(event.currentTarget.value);
                            }}
                        />
                    </div>
                    <Show when={user().is_bot}>
                        <div class="user-profile-manage-field">
                            <label class="user-profile-manage-label" for={email_id}>
                                {$t({defaultMessage: "Bot email (a-z, 0-9, and dashes only)"})}
                            </label>
                            <ShortNameInput
                                id={email_id}
                                value={short_name()}
                                disabled={feature_level() < bot_short_name_feature_level}
                                on_input={set_short_name}
                            />
                        </div>
                    </Show>
                    <Show when={!user().is_bot && user().delivery_email}>
                        {(email) => (
                            <div class="user-profile-manage-field">
                                <label class="user-profile-manage-label" for={email_id}>
                                    {$t({defaultMessage: "Email"})}
                                </label>
                                <input
                                    id={email_id}
                                    type="text"
                                    class="user-profile-input"
                                    value={email()}
                                    readonly
                                />
                            </div>
                        )}
                    </Show>
                    <div class="user-profile-manage-field">
                        <label class="user-profile-manage-label" for={user_id_id}>
                            {$t({defaultMessage: "User ID"})}
                        </label>
                        <input
                            id={user_id_id}
                            type="text"
                            class="user-profile-input"
                            value={String(user().user_id)}
                            readonly
                        />
                    </div>
                    <div class="user-profile-manage-field">
                        <label class="user-profile-manage-label" for={role_id}>
                            {user().is_bot
                                ? $t({defaultMessage: "Bot role"})
                                : $t({defaultMessage: "User role"})}
                        </label>
                        <select
                            id={role_id}
                            class="user-profile-input user-profile-select"
                            value={String(role())}
                            disabled={role_disabled()}
                            onChange={(event) => {
                                set_role(Number(event.currentTarget.value));
                            }}
                        >
                            <For each={role_options()}>
                                {(value) => (
                                    <option value={String(value)}>{role_name(value)}</option>
                                )}
                            </For>
                        </select>
                        <Show when={only_owner()}>
                            <p class="user-profile-manage-hint">
                                {$t({
                                    defaultMessage:
                                        "Because you are the only organization owner, you cannot change your role.",
                                })}
                            </p>
                        </Show>
                    </div>
                    <Show when={!user().is_bot}>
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
                                        set_edited_fields((all) => ({...all, [field.id]: value}));
                                    }}
                                />
                            )}
                        </For>
                    </Show>
                    <Show when={user().is_bot}>
                        <div class="user-profile-manage-field">
                            <label class="user-profile-manage-label" for={type_id}>
                                {$t({defaultMessage: "Bot type"})}
                            </label>
                            <input
                                id={type_id}
                                type="text"
                                class="user-profile-input"
                                value={bot_type_label(user().bot_type)}
                                readonly
                            />
                        </div>
                        <div class="user-profile-manage-field">
                            <label class="user-profile-manage-label" for={owner_id_id}>
                                {$t({defaultMessage: "Bot owner"})}
                            </label>
                            <SettingsDropdown
                                id={owner_id_id}
                                value={owner_id() ?? undefined}
                                options={owner_options()}
                                disabled={!is_organization_admin(state)}
                                text_if_value_not_in_options={$t({defaultMessage: "No owner"})}
                                on_change={set_owner_id}
                            />
                        </div>
                        <Show when={is_outgoing()}>
                            <div class="user-profile-manage-field">
                                <label class="user-profile-manage-label" for={payload_url_id}>
                                    {$t({defaultMessage: "Endpoint URL"})}
                                </label>
                                <input
                                    id={payload_url_id}
                                    type="url"
                                    class="user-profile-input"
                                    maxlength={2083}
                                    value={payload_url()}
                                    onInput={(event) => {
                                        set_payload_url(event.currentTarget.value);
                                    }}
                                />
                            </div>
                            <div class="user-profile-manage-field">
                                <label class="user-profile-manage-label" for={interface_id}>
                                    {$t({defaultMessage: "Webhook format"})}
                                </label>
                                <select
                                    id={interface_id}
                                    class="user-profile-input user-profile-select"
                                    value={String(interface_type())}
                                    onChange={(event) => {
                                        set_interface_type(Number(event.currentTarget.value));
                                    }}
                                >
                                    <option value="1">Zulip</option>
                                    <option value="2">
                                        {$t({defaultMessage: "Slack-compatible"})}
                                    </option>
                                </select>
                            </div>
                        </Show>
                        <Show when={user().bot_type === EMBEDDED_BOT_TYPE}>
                            <For each={Object.keys(server_bot().config_data)}>
                                {(key) => {
                                    const id = createUniqueId();
                                    return (
                                        <div class="user-profile-manage-field">
                                            <label class="user-profile-manage-label" for={id}>
                                                {key}
                                            </label>
                                            <input
                                                id={id}
                                                type="text"
                                                class="user-profile-input"
                                                value={config_data()[key] ?? ""}
                                                onInput={(event) => {
                                                    set_config_data({
                                                        ...config_data(),
                                                        [key]: event.currentTarget.value,
                                                    });
                                                }}
                                            />
                                        </div>
                                    );
                                }}
                            </For>
                        </Show>
                        <div class="user-profile-manage-field">
                            <span class="user-profile-manage-label">
                                {$t({defaultMessage: "Avatar"})}
                            </span>
                            <AvatarPicker
                                file={avatar()}
                                on_change={set_avatar}
                                upload_label={$t({defaultMessage: "Change avatar"})}
                                current_url={user().avatar_url ?? `/avatar/${user().user_id}`}
                            />
                        </div>
                        <Show when={user().is_active && is_bot_owner()}>
                            <div class="user-profile-manage-field">
                                <span class="user-profile-manage-label">
                                    {$t({defaultMessage: "Zuliprc configuration"})}{" "}
                                    <HelpLink url="/api/api-keys" />
                                </span>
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
                                    <CopyButton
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
                            </div>
                        </Show>
                    </Show>
                    <Show when={show_active_button()}>
                        <Show
                            when={confirming()}
                            fallback={
                                <div class="user-profile-manage-active">
                                    <Button
                                        variant="secondary"
                                        class={
                                            user().is_active
                                                ? "user-profile-deactivate"
                                                : "user-profile-reactivate"
                                        }
                                        disabled={only_owner()}
                                        onClick={() => {
                                            set_confirming(true);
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
                            }
                        >
                            <ActiveConfirm
                                user={user()}
                                on_cancel={() => {
                                    set_confirming(false);
                                }}
                                on_done={() => {
                                    set_confirming(false);
                                }}
                            />
                        </Show>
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
