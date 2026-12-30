// "Check a person": which of a channel's permissions one person has.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {SettingsDropdown} from "../settings/controls/settings_dropdown.tsx";
import {use_app} from "../state/app_context.ts";
import {plain_users} from "../state/plain_state.ts";
import type {User} from "../state/types.ts";
import {role_name} from "../user_roles.ts";
import {strcmp} from "../util.ts";

import type {ChannelGroupSettingName} from "./channel_settings_data.ts";

export type PersonCheck = {
    // The permissions the person has.
    allowed_names: ReadonlySet<ChannelGroupSettingName>;
    // Whole sentences about what the permissions do not explain.
    notes: readonly string[];
};

export function ChannelPersonCheck(props: {
    person: User | undefined;
    // Undefined until the channel's subscribers are loaded.
    check: PersonCheck | undefined;
    // Whether they could not be loaded.
    has_failed: boolean;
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
                            <Show
                                when={props.check}
                                fallback={
                                    props.has_failed
                                        ? $t({defaultMessage: "Could not load the subscribers."})
                                        : $t({defaultMessage: "Loading…"})
                                }
                            >
                                {(check) => (
                                    <>
                                        {$t(
                                            {
                                                defaultMessage:
                                                    "{name} ({role}) may do {allowed_count, number} of these {permission_count, number} things, by the choices here and the organization's settings.",
                                            },
                                            {
                                                name: person().full_name,
                                                role: role_name(person().role),
                                                allowed_count: check().allowed_names.size,
                                                permission_count: props.permission_count,
                                            },
                                        )}
                                        <For each={check().notes}>{(note) => ` ${note}`}</For>
                                    </>
                                )}
                            </Show>
                        </p>
                    </>
                )}
            </Show>
        </div>
    );
}
