// The user profile's tab to manage a user or bot: the name, the
// role, and deactivating or reactivating them, as zulip/zulip's
// admin_human_form.hbs, edit_bot_form.hbs, user_deactivation_ui.ts
// and user_profile.ts's show_edit_user_info_modal and
// show_edit_bot_info_modal (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, createSignal, createUniqueId} from "solid-js";

import {ApiError} from "../api/client.ts";
import type {UserChange} from "../api/user_profile.ts";
import {$t} from "../i18n.ts";
import {user_role_label} from "../layout/personal_menu.tsx";
import {use_app} from "../state/app_context.ts";
import type {User} from "../state/types.ts";

import {
    is_current_user_admin,
    is_current_user_owner,
    is_only_owner,
    role_owner,
    user_roles,
} from "./user_profile_data.ts";

// The web app's people.MAX_USER_NAME_LENGTH; the server checks it.
const MAX_USER_NAME_LENGTH = 100;
// How long "Saved" shows, as the web app's ui_report.success.
const SAVED_MS = 1200;

function error_text(error: unknown): string {
    return error instanceof ApiError
        ? error.message
        : $t({defaultMessage: "Could not reach the Zulip server."});
}

// The changes to send: only what differs from the server's values.
export function user_changes(user: User, full_name: string, role: number): UserChange {
    const change: UserChange = {};
    if (full_name.trim() !== user.full_name) {
        change.full_name = full_name.trim();
    }
    if (role !== user.role) {
        change.role = role;
    }
    return change;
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
    const owner_name = (): string | undefined => {
        const owner_id = props.user.bot_owner_id;
        const owner = owner_id === null ? undefined : state.users[owner_id];
        return owner !== undefined && !owner.is_active ? owner.full_name : undefined;
    };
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
        const owner = owner_name();
        if (owner !== undefined) {
            return $t(
                {
                    defaultMessage:
                        "Because the original owner of this bot {owner_name} is deactivated, you will become the owner for this bot.",
                },
                {owner_name: owner},
            );
        }
        return props.user.is_bot
            ? $t({defaultMessage: "Are you sure you want to reactivate this bot?"})
            : $t(
                  {
                      defaultMessage:
                          "{username} will have the same role, channel subscriptions, user group memberships, and other settings and permissions as they did prior to deactivation.",
                  },
                  {username: name},
              );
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
                <button
                    type="button"
                    class="user-profile-button"
                    disabled={pending()}
                    onClick={() => {
                        props.on_cancel();
                    }}
                >
                    {$t({defaultMessage: "Cancel"})}
                </button>
                <button
                    type="button"
                    class={[
                        "user-profile-button",
                        deactivating()
                            ? "user-profile-button-danger"
                            : "user-profile-button-primary",
                    ]}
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
                </button>
            </div>
        </div>
    );
}

export function UserProfileManage(props: {user: User; on_cancel: () => void}): JSX.Element {
    const {state, actions} = use_app();
    const user = (): User => props.user;
    const is_me = (): boolean => user().user_id === state.current_user_id;
    const [full_name, set_full_name] = createSignal(user().full_name);
    const [role, set_role] = createSignal(user().role);
    // A change from the server, such as another administrator's,
    // shows in the form, unless the field was edited here.
    createEffect(
        () => user().full_name,
        (name, previous) => {
            if (previous === undefined || full_name() === previous) {
                set_full_name(name);
            }
        },
    );
    createEffect(
        () => user().role,
        (value, previous) => {
            if (previous === undefined || role() === previous) {
                set_role(value);
            }
        },
    );
    const [saving, set_saving] = createSignal(false);
    const [saved, set_saved] = createSignal(false);
    const [error, set_error] = createSignal<string>();
    const [confirming, set_confirming] = createSignal(false);

    const changes = createMemo(() => user_changes(user(), full_name(), role()));
    const can_save = (): boolean =>
        !saving() && full_name().trim() !== "" && Object.keys(changes()).length > 0;

    const is_owner = (): boolean => is_current_user_owner(state);
    const only_owner = createMemo(() => is_only_owner(state, user()));
    // As disable_user_role_dropdown_if_needed, and for bots,
    // show_edit_bot_info_modal's disable_role_dropdown.
    const role_disabled = (): boolean =>
        only_owner() ||
        (user().role === role_owner && !is_owner()) ||
        (user().is_bot && !is_current_user_admin(state));
    const role_options = (): number[] =>
        user_roles.filter((value) => value !== role_owner || is_owner() || role() === role_owner);
    // Administrators who are not owners may not deactivate owners.
    // Bot owners may deactivate their bots; only administrators
    // reactivate users.
    const show_active_button = (): boolean =>
        !is_me() &&
        !(user().role === role_owner && !is_owner()) &&
        (user().is_active || is_current_user_admin(state));

    const name_id = createUniqueId();
    const email_id = createUniqueId();
    const user_id_id = createUniqueId();
    const role_id = createUniqueId();

    async function save(): Promise<void> {
        set_saving(true);
        set_error(undefined);
        try {
            await actions.update_user(user().user_id, changes());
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
                <Show when={user().is_bot ? user().email : user().delivery_email}>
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
                                <option value={String(value)}>{user_role_label(value)}</option>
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
                <Show when={show_active_button()}>
                    <Show
                        when={confirming()}
                        fallback={
                            <div class="user-profile-manage-active">
                                <button
                                    type="button"
                                    class={[
                                        "user-profile-button",
                                        user().is_active
                                            ? "user-profile-button-danger-subtle"
                                            : "user-profile-button-success-subtle",
                                    ]}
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
                                </button>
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
                <button
                    type="button"
                    class="user-profile-button"
                    disabled={saving()}
                    onClick={() => {
                        props.on_cancel();
                    }}
                >
                    {$t({defaultMessage: "Cancel"})}
                </button>
                <button
                    type="submit"
                    class="user-profile-button user-profile-button-primary"
                    disabled={!can_save()}
                    aria-busy={saving() ? "true" : undefined}
                >
                    {$t({defaultMessage: "Save changes"})}
                </button>
            </footer>
        </form>
    );
}
