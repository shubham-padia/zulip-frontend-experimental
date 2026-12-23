// The personal menu, under the current user's avatar at the right
// of the navbar, as zulip/zulip's navbar_personal_menu_popover.hbs
// (Apache-2.0), in the Frosted look. It has the items whose views
// this client has.

import "./personal_menu.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {PresenceDot} from "../controls/presence_dot.tsx";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {
    DismissIcon,
    EyeIcon,
    EyeOffIcon,
    GearIcon,
    LogOutIcon,
    MessageSquareIcon,
    SmileIcon,
    UserGroupIcon,
    UserIcon,
} from "../icons.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {PopoverMenuSeparator} from "../popovers/popover.tsx";
import {last_seen_status} from "../popovers/user_card_data.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {current_user_role} from "../state/permissions.ts";
import {presence_status} from "../state/presence.ts";
import {user_profile_hash} from "../user_profile/user_profile_route.ts";
import {role_name} from "../user_roles.ts";
import {cleared_status} from "../user_status/user_status_data.ts";
import {UserStatusDialog, user_status_overlay} from "../user_status/user_status_dialog.tsx";
import {UserStatusEmoji} from "../user_status/user_status_emoji.tsx";

import {AppearanceControls} from "./deferred_appearance_controls.tsx";
import {NavbarMenu, NavbarMenuButton, NavbarMenuLink} from "./navbar_menu.tsx";

// The user's avatar, with a presence dot.
function PersonalAvatar(props: {
    class: string;
    // Whether the dot's tooltip says what it means.
    explains_presence?: boolean;
}): JSX.Element {
    const {state} = use_app();
    const user = (): {avatar_url: string | null} | undefined => state.users[state.current_user_id];
    const status = createMemo(() => presence_status(state, state.current_user_id));
    return (
        <span class={["personal-avatar presence-holder", props.class]}>
            <img
                class="personal-avatar-image"
                src={user()?.avatar_url ?? `/avatar/${state.current_user_id}`}
                alt=""
            />
            <PresenceDot
                status={status()}
                tooltip={
                    props.explains_presence === true
                        ? last_seen_status(state, state.current_user_id, new Date())
                        : undefined
                }
            />
        </span>
    );
}

export function PersonalMenu(props: {
    // Whether to load the controls the menu shares with the settings.
    loads_appearance_controls: boolean;
    // Shown under the picture, where the button is a tab, and names
    // the menu there.
    tab_label?: string;
    // More items, before the one to log out.
    children?: JSX.Element;
}): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    const user = createMemo(() => state.users[state.current_user_id]);
    const invisible = (): boolean => !state.user_settings.presence_enabled;
    const status_overlay = user_status_overlay(state);
    const status_text = (): string | undefined => state.user_status_texts[state.current_user_id];
    const has_status = (): boolean =>
        status_text() !== undefined || state.user_status_emoji[state.current_user_id] !== undefined;

    const toggle_invisible = async (): Promise<void> => {
        await report_failure(state, actions.set_presence_enabled(invisible()));
    };

    const clear_status = async (): Promise<void> => {
        await report_failure(state, actions.update_user_status(cleared_status));
    };

    return (
        <>
            <NavbarMenu
                label={props.tab_label ?? $t({defaultMessage: "Personal menu"})}
                button_class="personal-menu-button"
                tooltip_hotkey="G →"
                menu_class="personal-menu"
                button={
                    <>
                        <PersonalAvatar class="personal-avatar-navbar" />
                        {props.tab_label}
                    </>
                }
                header={
                    <div class="personal-menu-header">
                        <PersonalAvatar class="personal-avatar-large" explains_presence />
                        <div class="personal-menu-header-text">
                            <div class="personal-menu-name">{user()?.full_name}</div>
                            <div class="personal-menu-role">
                                {role_name(current_user_role(state))}
                            </div>
                        </div>
                    </div>
                }
            >
                <Show when={has_status()}>
                    <div class="personal-menu-status" role="none">
                        <span class="personal-menu-status-content">
                            <UserStatusEmoji user_id={state.current_user_id} />
                            <Show
                                when={status_text()}
                                fallback={
                                    <i class="personal-menu-status-placeholder">
                                        {$t({defaultMessage: "No status text"})}
                                    </i>
                                }
                            >
                                {(text) => <span class="personal-menu-status-text">{text()}</span>}
                            </Show>
                        </span>
                        <button
                            type="button"
                            class="popover-menu-item navbar-menu-item personal-menu-clear-status"
                            role="menuitem"
                            aria-label={$t({defaultMessage: "Clear status"})}
                            data-tooltip={$t({defaultMessage: "Clear your status"})}
                            onClick={() => {
                                void clear_status();
                            }}
                        >
                            <DismissIcon class="popover-menu-item-icon" />
                        </button>
                    </div>
                </Show>
                <NavbarMenuButton
                    icon={<SmileIcon class="popover-menu-item-icon" />}
                    label={
                        has_status()
                            ? $t({defaultMessage: "Edit status"})
                            : $t({defaultMessage: "Set status"})
                    }
                    hotkey="Shift Y"
                    on_click={() => {
                        status_overlay.set_open(true);
                    }}
                />
                <NavbarMenuButton
                    icon={
                        invisible() ? (
                            <EyeIcon class="popover-menu-item-icon" />
                        ) : (
                            <EyeOffIcon class="popover-menu-item-icon" />
                        )
                    }
                    label={
                        invisible()
                            ? $t({defaultMessage: "Turn off invisible mode"})
                            : $t({defaultMessage: "Go invisible"})
                    }
                    on_click={() => {
                        void toggle_invisible();
                    }}
                />
                <PopoverMenuSeparator />
                <NavbarMenuLink
                    href={user_profile_hash(state.current_user_id)}
                    icon={<UserIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "View your profile"})}
                />
                <NavbarMenuLink
                    href={narrow_to_hash(
                        {kind: "dm", user_ids: [state.current_user_id]},
                        url_context,
                    )}
                    icon={<UserGroupIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "View messages with yourself"})}
                />
                <NavbarMenuLink
                    href={narrow_to_hash(
                        {
                            kind: "filter",
                            terms: [
                                {
                                    operator: "sender",
                                    operand: state.current_user_id,
                                    negated: false,
                                },
                            ],
                        },
                        url_context,
                    )}
                    icon={<MessageSquareIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "View messages sent"})}
                />
                <PopoverMenuSeparator />
                <NavbarMenuLink
                    href="#settings/profile"
                    icon={<GearIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Settings"})}
                />
                <Show when={props.loads_appearance_controls}>
                    <AppearanceControls />
                </Show>
                {props.children}
                <PopoverMenuSeparator />
                <NavbarMenuButton
                    icon={<LogOutIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Log out"})}
                    on_click={() => {
                        actions.log_out();
                    }}
                />
            </NavbarMenu>
            <UserStatusDialog />
        </>
    );
}
