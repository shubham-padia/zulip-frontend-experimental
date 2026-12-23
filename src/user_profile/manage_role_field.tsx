// The role of a user or bot, in the user profile's tab to manage them.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import type {SelectOption} from "../settings/settings_controls.tsx";
import {SettingsField, SettingsSelect} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {is_only_owner, is_organization_admin, is_organization_owner} from "../state/permissions.ts";
import type {User} from "../state/types.ts";
import {ROLE_OWNER, role_name, role_values} from "../user_roles.ts";

export function ManageRoleField(props: {
    user: User;
    // The role chosen here, not saved yet.
    role: number;
    on_change: (role: number) => void;
}): JSX.Element {
    const {state} = use_app();
    const role_id = createUniqueId();
    const is_owner = (): boolean => is_organization_owner(state);
    const only_owner = createMemo(() => is_only_owner(state, props.user.user_id));
    // As disable_user_role_dropdown_if_needed, and for bots,
    // show_edit_bot_info_modal's disable_role_dropdown.
    const role_disabled = (): boolean =>
        only_owner() ||
        (props.user.role === ROLE_OWNER && !is_owner()) ||
        (props.user.is_bot && !is_organization_admin(state));
    const role_options = (): SelectOption[] =>
        role_values
            .filter((value) => value !== ROLE_OWNER || is_owner() || props.role === ROLE_OWNER)
            .map((value) => ({value: String(value), label: role_name(value)}));

    return (
        <SettingsField
            label={
                props.user.is_bot ? $t({defaultMessage: "Role"}) : $t({defaultMessage: "User role"})
            }
            for_id={role_id}
            help_url="/help/user-roles"
        >
            <SettingsSelect
                id={role_id}
                value={String(props.role)}
                options={role_options()}
                disabled={role_disabled()}
                on_change={(value) => {
                    props.on_change(Number(value));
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
    );
}
