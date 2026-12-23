// Deactivating and reactivating a user or bot from their profile, as
// zulip/zulip's user_deactivation_ui.ts (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createMemo} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {DeactivateBotDialog, ReactivateBotDialog} from "../settings/sections/bot_dialogs.tsx";
import {DeactivateUserDialog, ReactivateUserDialog} from "../settings/sections/user_dialogs.tsx";
import {use_app} from "../state/app_context.ts";
import {is_only_owner, is_organization_admin, is_organization_owner} from "../state/permissions.ts";
import type {User} from "../state/types.ts";
import {ROLE_OWNER} from "../user_roles.ts";

// Asks before deactivating or reactivating.
export function ChangeActiveDialog(props: {user: User; on_close: () => void}): JSX.Element {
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

// The button, for those who may use it. Its dialog cannot be inside
// the form, so the form's owner opens it.
export function ChangeActiveSection(props: {user: User; on_click: () => void}): JSX.Element {
    const {state} = use_app();
    const is_me = (): boolean => props.user.user_id === state.current_user_id;
    const only_owner = createMemo(() => is_only_owner(state, props.user.user_id));
    // Administrators who are not owners may not deactivate owners.
    // Bot owners may deactivate their bots; only administrators
    // reactivate users.
    const show_active_button = (): boolean =>
        !is_me() &&
        (props.user.role !== ROLE_OWNER || is_organization_owner(state)) &&
        (props.user.is_active || (is_organization_admin(state) && !props.user.is_deleted));

    return (
        <Show when={show_active_button()}>
            <div
                class={{
                    "user-profile-manage-active": true,
                    "user-profile-manage-danger-zone": props.user.is_active,
                }}
            >
                <Show when={props.user.is_active}>
                    <h3 class="user-profile-manage-danger-title">
                        {$t({defaultMessage: "Danger zone"})}
                    </h3>
                </Show>
                <Button
                    variant="secondary"
                    class={
                        props.user.is_active ? "user-profile-deactivate" : "user-profile-reactivate"
                    }
                    disabled={only_owner()}
                    onClick={() => {
                        props.on_click();
                    }}
                >
                    {props.user.is_bot
                        ? props.user.is_active
                            ? $t({defaultMessage: "Deactivate bot"})
                            : $t({defaultMessage: "Reactivate bot"})
                        : props.user.is_active
                          ? $t({defaultMessage: "Deactivate user"})
                          : $t({defaultMessage: "Reactivate user"})}
                </Button>
            </div>
        </Show>
    );
}
