// The user list's menu, as zulip/zulip's buddy_list_popover.hbs
// (Apache-2.0): the user list style, and a link to invite users.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {UserPlusIcon} from "../icons.tsx";
import {invite_hash} from "../invite/invite_state.ts";
import {can_invite_to_organization} from "../right_sidebar/buddy_data.ts";
import {use_app} from "../state/app_context.ts";
import type {UserListStyle} from "../state/types.ts";

import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";
import type {PopoverChoice} from "./popover_choices.tsx";
import {PopoverChoiceGroup} from "./popover_choices.tsx";
import type {PopoverPlacement} from "./popover_position.ts";

export function BuddyListPopover(props: {
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    // As the web app's settings_config.user_list_style_values.
    const styles: PopoverChoice<UserListStyle>[] = [
        {value: "compact", label: $t({defaultMessage: "Compact"})},
        {value: "with_status", label: $t({defaultMessage: "Show status text"})},
        {value: "with_avatar", label: $t({defaultMessage: "Show avatar"})},
    ];
    return (
        <Popover
            anchor={props.anchor}
            placement={props.placement}
            label={$t({defaultMessage: "User list menu"})}
            role="menu"
            class="buddy-list-popover"
            on_close={props.on_close}
        >
            <PopoverChoiceGroup
                title={$t({defaultMessage: "User list style"})}
                choices={styles}
                current={state.user_settings.user_list_style}
                on_choose={(style) => {
                    void report_failure(state, actions.set_user_list_style(style));
                }}
            />
            <Show when={can_invite_to_organization(state)}>
                <PopoverMenuSeparator />
                <PopoverMenuItem
                    icon={<UserPlusIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Invite users to organization"})}
                    href={invite_hash}
                />
            </Show>
        </Popover>
    );
}
