// The user list's menu, as zulip/zulip's buddy_list_popover.hbs
// (Apache-2.0): the user list style, and a link to invite users.

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t} from "../i18n.ts";
import {CheckIcon, UserPlusIcon} from "../icons.tsx";
import {invite_hash} from "../invite/invite_state.ts";
import {can_invite_to_organization} from "../right_sidebar/buddy_data.ts";
import {use_app} from "../state/app_context.ts";
import type {UserListStyle} from "../state/types.ts";

import {ignore_failure} from "./channel_popover.tsx";
import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";
import "./buddy_list_popover.css";

export function BuddyListPopover(props: {
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    // As the web app's settings_config.user_list_style_values.
    const styles: {style: UserListStyle; label: string}[] = [
        {style: "compact", label: $t({defaultMessage: "Compact"})},
        {style: "with_status", label: $t({defaultMessage: "Show status text"})},
        {style: "with_avatar", label: $t({defaultMessage: "Show avatar"})},
    ];
    const title = $t({defaultMessage: "User list style"});
    return (
        <Popover
            anchor={props.anchor}
            placement={props.placement}
            label={$t({defaultMessage: "User list menu"})}
            role="menu"
            class="buddy-list-popover"
            on_close={props.on_close}
        >
            <div class="popover-menu-header" aria-hidden="true">
                {title}
            </div>
            <div class="buddy-list-style-choices" role="group" aria-label={title}>
                <For each={styles}>
                    {(choice) => (
                        <button
                            type="button"
                            class="popover-menu-item buddy-list-style-choice"
                            role="menuitemradio"
                            aria-checked={
                                choice.style === state.user_settings.user_list_style
                                    ? "true"
                                    : "false"
                            }
                            onClick={() => {
                                if (choice.style !== state.user_settings.user_list_style) {
                                    void ignore_failure(actions.set_user_list_style(choice.style));
                                }
                            }}
                        >
                            <span class="popover-menu-item-label">{choice.label}</span>
                            <CheckIcon class="buddy-list-style-check" />
                        </button>
                    )}
                </For>
            </div>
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
