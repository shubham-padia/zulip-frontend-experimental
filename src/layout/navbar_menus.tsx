// The help menu and the gear menu, at the right of the navbar, as
// zulip/zulip's navbar_help_menu_popover.hbs and
// navbar_gear_menu_popover.hbs (Apache-2.0), in the Frosted look.
// They have the items whose pages exist: the Zulip server's own
// pages open in a new tab.

import "./navbar_menus.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";
import * as z from "zod/mini";

import {channels_settings_section_url} from "../channels/channels_route.ts";
import {
    DEMO_ORGANIZATIONS_HELP_URL,
    open_convert_dialog,
} from "../demo_organizations/demo_organization.ts";
import {groups_tab_hash} from "../groups/groups_route.ts";
import {AboutZulipDialog} from "../help/about_zulip.tsx";
import {about_zulip_hash} from "../help/help_hash.ts";
import {info_overlay} from "../help/info_overlay_state.ts";
import {server_version_text} from "../help/server_version.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {
    ArrowUpToLineIcon,
    EditIcon,
    FileTextIcon,
    GearIcon,
    GitPullRequestIcon,
    GlobeIcon,
    HandshakeIcon,
    HashtagIcon,
    HelpIcon,
    HouseIcon,
    InfoIcon,
    KeyboardIcon,
    LifeBuoyIcon,
    LogInIcon,
    MonitorIcon,
    PollIcon,
    SearchIcon,
    UserGroupIcon,
    UserPlusIcon,
} from "../icons.tsx";
import {can_invite_users} from "../invite/invite_form.ts";
import {open_invite_dialog} from "../invite/invite_state.ts";
import {PopoverMenuSeparator} from "../popovers/popover.tsx";
import {create_overlay_hash} from "../routing/overlay_hash.ts";
import {use_server_page_url} from "../routing/server_page_url.ts";
import {PLAN_TYPE_SELF_HOSTED, realm_plan_type} from "../settings/realm_plan.ts";
import {read_setting} from "../settings/settings_data.ts";
import {SettingsIcon} from "../settings/settings_icons.tsx";
import {use_app} from "../state/app_context.ts";
import {is_organization_admin, is_organization_owner} from "../state/permissions.ts";

import {AppearanceControls} from "./deferred_appearance_controls.tsx";
import {GearMenuBillingItems, GearMenuPlanName, GearMenuPlanOffers} from "./gear_menu_plan.tsx";
import {NavbarMenu, NavbarMenuButton, NavbarMenuLink} from "./navbar_menu.tsx";
import {open_select_language} from "./select_language.ts";

const SERVER_UPGRADE_URL = "https://zulip.readthedocs.io/en/stable/production/upgrade.html";

// What a menu's button shows: its icon, with a label below it where
// the button is one of a phone's tabs.
function MenuButtonContent(props: {icon: JSX.Element; tab_label: string | undefined}): JSX.Element {
    return (
        <Show when={props.tab_label} fallback={props.icon}>
            {(label) => (
                <>
                    <span class="phone-tab-icon">{props.icon}</span>
                    {label()}
                </>
            )}
        </Show>
    );
}

export function HelpMenu(props: {
    menu_ref?: (element: HTMLElement) => void;
    // Shown under the icon, where the button is a tab, and names the
    // menu there.
    tab_label?: string | undefined;
}): JSX.Element {
    const {state} = use_app();
    const server_page_url = use_server_page_url();
    const overlay = info_overlay(state);
    const [about_open, set_about_open] = createSignal(false);
    const about_hash = create_overlay_hash((hash) => hash === about_zulip_hash);
    return (
        <>
            <NavbarMenu
                menu_ref={(element) => {
                    props.menu_ref?.(element);
                }}
                label={props.tab_label ?? $t({defaultMessage: "Help menu"})}
                button_class={
                    props.tab_label === undefined
                        ? "navbar-icon-button help-menu-button"
                        : "phone-tab help-menu-button"
                }
                tooltip_hotkey="G ←"
                menu_class="help-menu"
                button={
                    <MenuButtonContent
                        icon={<HelpIcon class="app-icon" />}
                        tab_label={props.tab_label}
                    />
                }
            >
                <NavbarMenuLink
                    href={server_page_url("/help/")}
                    external
                    icon={<HelpIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Help center"})}
                />
                <NavbarMenuButton
                    icon={<KeyboardIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Keyboard shortcuts"})}
                    on_click={() => {
                        overlay.open("keyboard-shortcuts");
                    }}
                />
                <Show when={!state.is_spectator}>
                    <NavbarMenuButton
                        icon={<EditIcon class="popover-menu-item-icon" />}
                        label={$t({defaultMessage: "Message formatting"})}
                        on_click={() => {
                            overlay.open("message-formatting");
                        }}
                    />
                </Show>
                <NavbarMenuButton
                    icon={<SearchIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Search filters"})}
                    on_click={() => {
                        overlay.open("search-filters");
                    }}
                />
                <NavbarMenuButton
                    icon={<InfoIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "About Zulip"})}
                    on_click={() => {
                        set_about_open(true);
                    }}
                />
                <Show when={state.page_params.corporate_enabled}>
                    <NavbarMenuLink
                        href={server_page_url("/help/contact-support")}
                        external
                        icon={<LifeBuoyIcon class="popover-menu-item-icon" />}
                        label={$t({defaultMessage: "Contact support"})}
                    />
                    <Show when={is_organization_admin(state)}>
                        <NavbarMenuLink
                            href={server_page_url("/contact-sales")}
                            external
                            icon={<HandshakeIcon class="popover-menu-item-icon" />}
                            label={$t({defaultMessage: "Contact sales"})}
                        />
                    </Show>
                </Show>
            </NavbarMenu>
            <Show when={about_open() || about_hash.hash() !== undefined}>
                <AboutZulipDialog
                    on_close={() => {
                        set_about_open(false);
                        about_hash.leave();
                    }}
                />
            </Show>
        </>
    );
}

export function GearMenu(props: {
    menu_ref?: (element: HTMLElement) => void;
    // As HelpMenu's.
    tab_label?: string | undefined;
    // Whether to load the controls the menu shares with the settings.
    loads_appearance_controls: boolean;
}): JSX.Element {
    const {state, actions} = use_app();
    const is_guest = (): boolean => state.users[state.current_user_id]?.is_guest ?? false;
    const server_page_url = use_server_page_url();
    const version_setting = (key: "zulip_version" | "zulip_merge_base"): string =>
        read_setting(state.settings_data, key, z.string()) ?? "";
    const is_self_hosted = (): boolean =>
        realm_plan_type(state.settings_data) === PLAN_TYPE_SELF_HOSTED;
    let menu: HTMLElement | undefined;
    // As Zulip's gear_menu.toggle, g opens the menu, and g in it
    // closes it.
    use_hotkeys({
        keys: ["G"],
        priority: hotkey_priority.app,
        run() {
            if (menu === undefined) {
                return false;
            }
            menu.showPopover();
            // The menu focuses its first item on its toggle event,
            // which comes later; a quick second g should find focus
            // in the menu already.
            menu.querySelector<HTMLElement>(".navbar-menu-item")?.focus();
            return true;
        },
    });
    use_hotkeys({
        keys: ["G"],
        priority: hotkey_priority.overlay,
        // The list of items, which takes the menu's other keys.
        overlay: () => menu?.querySelector("[role='menu']") ?? undefined,
        run() {
            if (menu === undefined) {
                return false;
            }
            menu.hidePopover();
            // As when Esc closes it, focus goes back to the button,
            // rather than staying on the hidden item.
            document
                .querySelector<HTMLElement>(`[popovertarget="${CSS.escape(menu.id)}"]`)
                ?.focus();
            return true;
        },
    });
    return (
        <NavbarMenu
            menu_ref={(element) => {
                menu = element;
                props.menu_ref?.(element);
            }}
            label={props.tab_label ?? $t({defaultMessage: "Main menu"})}
            button_class={
                props.tab_label === undefined
                    ? "navbar-icon-button gear-menu-button"
                    : "phone-tab gear-menu-button"
            }
            tooltip_hotkey="G"
            menu_class="gear-menu"
            button={
                <MenuButtonContent
                    icon={<GearIcon class="app-icon" />}
                    tab_label={props.tab_label}
                />
            }
            header={
                <div class="gear-menu-header">
                    <div class="gear-menu-realm-name">{state.realm.realm_name}</div>
                    <div class="gear-menu-realm-url">{state.realm.realm_url}</div>
                    <Show when={is_self_hosted()} fallback={<GearMenuPlanName />}>
                        <a class="gear-menu-header-link navbar-menu-link" href={about_zulip_hash}>
                            {server_version_text(
                                version_setting("zulip_version"),
                                version_setting("zulip_merge_base"),
                            )}
                        </a>
                    </Show>
                </div>
            }
        >
            <Show when={is_self_hosted() && state.realm.server_needs_upgrade}>
                <NavbarMenuLink
                    href={SERVER_UPGRADE_URL}
                    external
                    icon={<ArrowUpToLineIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Upgrade to the latest release"})}
                />
                <PopoverMenuSeparator />
            </Show>
            <Show when={state.realm.demo_organization_scheduled_deletion_date !== undefined}>
                <NavbarMenuLink
                    href={DEMO_ORGANIZATIONS_HELP_URL}
                    external
                    icon={<InfoIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Demo organization"})}
                />
                <Show when={is_organization_owner(state)}>
                    <NavbarMenuButton
                        icon={<HouseIcon class="popover-menu-item-icon" />}
                        label={$t({defaultMessage: "Convert into permanent organization"})}
                        on_click={open_convert_dialog}
                    />
                </Show>
                <PopoverMenuSeparator />
            </Show>
            <GearMenuPlanOffers />
            {/* As the web app, spectators choose how the app looks
                here, since they have no personal menu. */}
            <Show
                when={!state.is_spectator}
                fallback={
                    <>
                        <Show when={props.loads_appearance_controls}>
                            <AppearanceControls />
                        </Show>
                        <NavbarMenuButton
                            icon={<GlobeIcon class="popover-menu-item-icon" />}
                            label={$t({defaultMessage: "Select language"})}
                            on_click={open_select_language}
                        />
                    </>
                }
            >
                <NavbarMenuLink
                    href={channels_settings_section_url("subscribed")}
                    icon={<HashtagIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Channel settings"})}
                />
                <NavbarMenuLink
                    href="#organization"
                    icon={<SettingsIcon name="building" class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Organization settings"})}
                />
                <Show when={!is_guest()}>
                    <NavbarMenuLink
                        href={groups_tab_hash("your")}
                        icon={<UserGroupIcon class="popover-menu-item-icon" />}
                        label={$t({defaultMessage: "Group settings"})}
                    />
                </Show>
                <NavbarMenuLink
                    href="#settings"
                    icon={<GearIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Personal settings"})}
                />
                <Show when={!is_guest()}>
                    <NavbarMenuLink
                        href={server_page_url("/stats")}
                        external
                        icon={<PollIcon class="popover-menu-item-icon" />}
                        label={$t({defaultMessage: "Usage statistics"})}
                    />
                </Show>
            </Show>
            <PopoverMenuSeparator />
            <NavbarMenuLink
                href={server_page_url(state.page_params.apps_page_url)}
                external
                icon={<MonitorIcon class="popover-menu-item-icon" />}
                label={$t({defaultMessage: "Desktop & mobile apps"})}
            />
            <NavbarMenuLink
                href={server_page_url("/integrations/")}
                external
                icon={<GitPullRequestIcon class="popover-menu-item-icon" />}
                label={$t({defaultMessage: "Integrations"})}
            />
            <NavbarMenuLink
                href={server_page_url("/api/")}
                external
                icon={<FileTextIcon class="popover-menu-item-icon" />}
                label={$t({defaultMessage: "API documentation"})}
            />
            <GearMenuBillingItems />
            <Show when={can_invite_users(state)}>
                <PopoverMenuSeparator />
                <NavbarMenuButton
                    icon={<UserPlusIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Invite users"})}
                    on_click={open_invite_dialog}
                />
            </Show>
            <Show when={state.is_spectator}>
                <PopoverMenuSeparator />
                <NavbarMenuButton
                    icon={<LogInIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "Log in"})}
                    on_click={actions.log_in}
                />
            </Show>
        </NavbarMenu>
    );
}
