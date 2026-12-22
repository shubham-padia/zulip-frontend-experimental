// The dialog in which an administrator edits a user's name, role and
// custom profile fields, as zulip/zulip's admin_human_form.hbs and
// user_profile.ts's show_edit_user_info_modal (Apache-2.0).

import "./edit_user_dialog.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";

import type {ProfileDataChange} from "../../api/user_profile.ts";
import {update_user} from "../../api/user_profile.ts";
import {create_form_value} from "../../forms/form_value.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {is_only_owner, is_organization_owner} from "../../state/permissions.ts";
import {ROLE_MEMBER, ROLE_OWNER, role_name, role_values} from "../../user_roles.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {
    SettingsButton,
    SettingsField,
    SettingsSelect,
    SettingsTextInput,
} from "../settings_controls.tsx";

import {read_user_details} from "./people_data.ts";
import {USER, parse_user_ids, read_profile_fields} from "./profile_field_data.ts";
import {ProfileFieldInput} from "./profile_field_input.tsx";

// The web app's people.MAX_USER_NAME_LENGTH; the server checks it.
const MAX_USER_NAME_LENGTH = 100;

// The changes to send for an edited user: only what differs from the
// server's values, as the web app's edit form.
export function user_changes(
    before: {full_name: string; role: number; profile_data: Record<string, string>},
    after: {full_name: string; role: number; profile_data: Record<string, string>},
    user_field_ids: ReadonlySet<number>,
): {full_name?: string; role?: number; profile_data?: ProfileDataChange[]} {
    const changes: {full_name?: string; role?: number; profile_data?: ProfileDataChange[]} = {};
    if (after.full_name !== before.full_name) {
        changes.full_name = after.full_name;
    }
    if (after.role !== before.role) {
        changes.role = after.role;
    }
    const profile_data: ProfileDataChange[] = [];
    for (const [id, value] of Object.entries(after.profile_data)) {
        if (value === (before.profile_data[id] ?? "")) {
            continue;
        }
        const field_id = Number(id);
        profile_data.push({
            id: field_id,
            value: user_field_ids.has(field_id) ? parse_user_ids(value) : value,
        });
    }
    if (profile_data.length > 0) {
        changes.profile_data = profile_data;
    }
    return changes;
}

export function EditUserDialog(props: {
    user_id: number;
    on_close: () => void;
    // Opens the dialog that deactivates or reactivates the user.
    on_change_active: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const user = (): (typeof state.users)[number] | undefined => state.users[props.user_id];
    const details = createMemo(() => read_user_details(state.settings_data).get(props.user_id));
    const fields = createMemo(() => read_profile_fields(state.settings_data));
    const before = (): {full_name: string; role: number; profile_data: Record<string, string>} => ({
        full_name: user()?.full_name ?? "",
        role: user()?.role ?? ROLE_MEMBER,
        profile_data: details()?.profile_data ?? {},
    });

    const [full_name, set_full_name] = create_form_value(() => before().full_name);
    const [role, set_role] = create_form_value(() => before().role);
    const [profile_data, set_profile_data] = createSignal<Record<string, string>>({});
    const field_value = (id: number): string =>
        profile_data()[String(id)] ?? before().profile_data[String(id)] ?? "";

    const current_is_owner = createMemo(() => is_organization_owner(state));
    const only_owner = createMemo(() => is_only_owner(state, props.user_id));
    // An owner's role may be changed only by an owner, and the only
    // owner may not give up the role.
    const role_disabled = createMemo(
        () => only_owner() || (before().role === ROLE_OWNER && !current_is_owner()),
    );
    const role_options = createMemo(() =>
        role_values
            .filter((value) => value !== ROLE_OWNER || current_is_owner())
            .map((value) => ({value: String(value), label: role_name(value)})),
    );
    const hide_active_button = (): boolean => before().role === ROLE_OWNER && !current_is_owner();

    const name_id = createUniqueId();
    const email_id = createUniqueId();
    const user_id_id = createUniqueId();
    const role_id = createUniqueId();

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Manage user"})}
            submit_label={$t({defaultMessage: "Save changes"})}
            on_submit={async () => {
                const user_field_ids = new Set(
                    fields()
                        .filter((field) => field.type === USER)
                        .map((field) => field.id),
                );
                const changes = user_changes(
                    before(),
                    {
                        full_name: full_name(),
                        role: role(),
                        profile_data: {...before().profile_data, ...profile_data()},
                    },
                    user_field_ids,
                );
                if (Object.keys(changes).length > 0) {
                    await update_user(account, props.user_id, false, changes);
                }
            }}
            on_close={props.on_close}
        >
            <div class="edit-user-form">
                <SettingsField label={$t({defaultMessage: "Name"})} for_id={name_id}>
                    <SettingsTextInput
                        id={name_id}
                        value={full_name()}
                        maxlength={MAX_USER_NAME_LENGTH}
                        on_input={set_full_name}
                    />
                </SettingsField>
                <Show when={user()?.delivery_email}>
                    {(email) => (
                        <SettingsField label={$t({defaultMessage: "Email"})} for_id={email_id}>
                            <input
                                id={email_id}
                                type="text"
                                class="settings-text-input"
                                value={email()}
                                readonly
                            />
                        </SettingsField>
                    )}
                </Show>
                <SettingsField label={$t({defaultMessage: "User ID"})} for_id={user_id_id}>
                    <input
                        id={user_id_id}
                        type="text"
                        class="settings-text-input"
                        value={String(props.user_id)}
                        readonly
                    />
                </SettingsField>
                <SettingsField
                    label={$t({defaultMessage: "User role"})}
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
                        <p class="settings-field-description">
                            {$t({
                                defaultMessage:
                                    "Because you are the only organization owner, you cannot change your role.",
                            })}
                        </p>
                    </Show>
                </SettingsField>
                <For each={fields()}>
                    {(field) => (
                        <ProfileFieldInput
                            field={field}
                            value={field_value(field.id)}
                            disabled={false}
                            on_change={(value) => {
                                set_profile_data((all) => ({...all, [String(field.id)]: value}));
                            }}
                        />
                    )}
                </For>
                <Show when={!hide_active_button()}>
                    <div class="edit-user-active">
                        <Show
                            when={user()?.is_active}
                            fallback={
                                <SettingsButton variant="quiet" on_click={props.on_change_active}>
                                    {$t({defaultMessage: "Reactivate user"})}
                                </SettingsButton>
                            }
                        >
                            <span
                                data-tooltip={
                                    only_owner()
                                        ? $t({
                                              defaultMessage:
                                                  "Because you are the only organization owner, you cannot deactivate your account.",
                                          })
                                        : undefined
                                }
                            >
                                <SettingsButton
                                    variant="danger"
                                    disabled={only_owner()}
                                    on_click={props.on_change_active}
                                >
                                    {$t({defaultMessage: "Deactivate user"})}
                                </SettingsButton>
                            </span>
                        </Show>
                    </div>
                </Show>
            </div>
        </SettingsDialog>
    );
}
