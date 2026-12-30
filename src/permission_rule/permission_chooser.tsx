// The list under a permission rule: every role, group and person that
// may have the permission, with a check mark at those that do, and a
// field that finds them. A click changes the rule at once, and the list
// stays open for more.

import "../channels/channel_tile.css";

import type {JSX} from "@solidjs/web";
import {Match, Switch, createMemo, untrack} from "solid-js";

import type {GroupPermissionSettingConfig} from "../api/register.ts";
import {Chooser, ChooserPersonRow, ChooserRow} from "../controls/chooser.tsx";
import {GroupTile} from "../groups/group_tile.tsx";
import {$t} from "../i18n.ts";
import {RoleIcon} from "../icons.tsx";
import {items_from_text} from "../pills/pill_text.ts";
import type {GroupSettingSuggestionOptions} from "../settings/realm_settings_data.ts";
import {get_group_setting_suggestions} from "../settings/realm_settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {get_group_setting_members} from "../state/group_setting_value.ts";
import {plain_user_groups, plain_users} from "../state/plain_state.ts";
import type {AppState, GroupSettingValue, UserGroup} from "../state/types.ts";

import type {PermissionChoice} from "./permission_holders.ts";
import {
    choice_key,
    choice_name,
    count_choice,
    is_chosen,
    is_needed,
    permission_choices,
    toggle_choice,
} from "./permission_holders.ts";

function RoleTile(): JSX.Element {
    return (
        <span class="channel-tile chooser-picture chooser-role">
            <RoleIcon class="channel-tile-icon" />
        </span>
    );
}

function ChoiceRow(props: {
    choice: PermissionChoice;
    nobody_text: string;
    count: number | undefined;
}): JSX.Element {
    return (
        <Switch>
            <Match when={props.choice.type === "nobody"}>
                <ChooserRow picture={<RoleTile />} name={props.nobody_text} count={props.count} />
            </Match>
            <Match when={props.choice.type === "user" && props.choice.user}>
                {(user) => <ChooserPersonRow user={user()} />}
            </Match>
            <Match when={props.choice.type === "user_group" && props.choice}>
                {(choice) => (
                    <ChooserRow
                        picture={
                            choice().group.is_system_group ? (
                                <RoleTile />
                            ) : (
                                <GroupTile class="chooser-picture" />
                            )
                        }
                        name={choice_name(choice())}
                        count={props.count}
                    />
                )}
            </Match>
        </Switch>
    );
}

export function PermissionChooser(props: {
    value: GroupSettingValue;
    config: GroupPermissionSettingConfig;
    nobody_text: string;
    permission_group: UserGroup | undefined;
    // The width of the rule, in pixels.
    width: number;
    // Also gives the key of what was chosen.
    on_change: (value: GroupSettingValue, key: string) => void;
}): JSX.Element {
    const {state} = use_app();
    const plain_state = (): Pick<AppState, "users" | "user_groups"> => ({
        users: plain_users(state),
        user_groups: plain_user_groups(state),
    });
    const suggestion_options = (): GroupSettingSuggestionOptions => ({
        config: props.config,
        state: plain_state(),
        waiting_period_threshold: state.realm.realm_waiting_period_threshold,
        permission_group:
            props.permission_group === undefined
                ? undefined
                : plain_user_groups(state)[props.permission_group.id],
    });
    const members = createMemo(() => get_group_setting_members(props.value, state));

    // Adds all that a pasted list names.
    function add_names(text: string): string | undefined {
        const {items, rest} = items_from_text(
            text,
            (name) => get_group_setting_suggestions(name, suggestion_options()),
            (user_id) => state.users[user_id]?.full_name,
        );
        const added = items.filter((item) => !is_chosen(item, members()));
        const last = added.at(-1);
        if (last === undefined) {
            return undefined;
        }
        let value = props.value;
        for (const item of added) {
            value = toggle_choice(value, item, state);
        }
        props.on_change(value, choice_key(last));
        return rest;
    }

    return (
        <Chooser<PermissionChoice>
            // Not worked out again for a change of the setting, so that no
            // row moves under the pointer.
            find={(query) =>
                permission_choices(query, {
                    ...suggestion_options(),
                    value: untrack(() => props.value),
                })
            }
            label={$t({defaultMessage: "Roles, groups and people"})}
            // There are only a few roles.
            field_label={
                props.config.require_system_group
                    ? undefined
                    : $t({defaultMessage: "Role, group or person"})
            }
            width={props.width}
            is_chosen={(choice) => is_chosen(choice, members())}
            disabled_reason={(choice) =>
                is_needed(choice, members(), props.config)
                    ? $t({defaultMessage: "Choose who else has this permission first."})
                    : undefined
            }
            on_choose={(choice) => {
                if (!is_needed(choice, members(), props.config)) {
                    props.on_change(toggle_choice(props.value, choice, state), choice_key(choice));
                }
            }}
            on_paste_names={add_names}
            render_option={(choice) => (
                <ChoiceRow
                    choice={choice}
                    nobody_text={props.nobody_text}
                    count={count_choice(choice, plain_state(), props.config.allow_everyone_group)}
                />
            )}
        />
    );
}
