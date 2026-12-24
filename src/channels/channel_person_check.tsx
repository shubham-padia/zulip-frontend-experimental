// "Check a person": which of a channel's permissions one person has.

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {SettingsDropdown} from "../settings/controls/settings_dropdown.tsx";
import {use_app} from "../state/app_context.ts";
import {plain_users} from "../state/plain_state.ts";
import type {User} from "../state/types.ts";
import {role_name} from "../user_roles.ts";
import {strcmp} from "../util.ts";

export function ChannelPersonCheck(props: {
    person: User | undefined;
    // How many of the permissions the person has.
    allowed_count: number;
    permission_count: number;
    on_change: (user_id: number | undefined) => void;
}): JSX.Element {
    const {state} = use_app();
    const options = createMemo(() =>
        Object.values(plain_users(state))
            .filter((user) => user.is_active && !user.is_bot)
            .toSorted((a, b) => strcmp(a.full_name, b.full_name))
            .map((user) => ({
                value: user.user_id,
                name: user.full_name,
                description: role_name(user.role),
            })),
    );
    return (
        <div class="channel-person-check">
            <SettingsDropdown
                class="channel-person-check-button"
                label={$t({defaultMessage: "Check a person"})}
                value={props.person?.user_id}
                options={options()}
                text_if_value_not_in_options={$t({defaultMessage: "Check a person"})}
                on_change={props.on_change}
            />
            <Show when={props.person}>
                {(person) => (
                    <>
                        <IconButton
                            label={$t({defaultMessage: "Stop checking"})}
                            icon={CloseIcon}
                            size="bar"
                            onClick={() => {
                                props.on_change(undefined);
                            }}
                        />
                        <p class="channel-person-check-result" role="status">
                            {$t(
                                {
                                    defaultMessage:
                                        "{name} ({role}) may do {allowed_count, number} of these {permission_count, number} things, by the choices here and the organization's settings.",
                                },
                                {
                                    name: person().full_name,
                                    role: role_name(person().role),
                                    allowed_count: props.allowed_count,
                                    permission_count: props.permission_count,
                                },
                            )}
                        </p>
                    </>
                )}
            </Show>
        </div>
    );
}
