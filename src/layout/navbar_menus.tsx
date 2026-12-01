// The help menu and the gear menu, at the right of the navbar, as
// zulip/zulip's navbar_help_menu_popover.hbs and
// navbar_gear_menu_popover.hbs (Apache-2.0), in the Frosted look.
// They have the items whose pages exist: the Zulip server's own
// pages open in a new tab.

import "./navbar_menus.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {AboutZulipDialog} from "../help/about_zulip.tsx";
import {info_overlay} from "../help/info_overlay.tsx";
import {$t} from "../i18n.ts";
import {
    EditIcon,
    FileTextIcon,
    GearIcon,
    GitPullRequestIcon,
    HelpIcon,
    InfoIcon,
    KeyboardIcon,
    MonitorIcon,
    SearchIcon,
} from "../icons.tsx";
import {SettingsIcon} from "../settings/settings_icons.tsx";
import {use_app} from "../state/app_context.ts";

import {NavbarMenu, NavbarMenuButton, NavbarMenuLink, NavbarMenuSeparator} from "./navbar_menu.tsx";

// As the web app's apps_page_url for a server without Zulip Cloud's
// corporate pages.
const APPS_PAGE_URL = "https://zulip.com/apps/";

// The URL of a page the Zulip server serves, such as "/help/".
function use_server_page_url(): (path: string) => string {
    const {state} = use_app();
    return (path) => new URL(path, state.realm.realm_url).href;
}

export function HelpMenu(): JSX.Element {
    const {state} = use_app();
    const server_page_url = use_server_page_url();
    const overlay = info_overlay(state);
    const [about_open, set_about_open] = createSignal(false);
    return (
        <>
            <NavbarMenu
                label={$t({defaultMessage: "Help menu"})}
                button_class="navbar-icon-button help-menu-button"
                menu_class="help-menu"
                button={<HelpIcon class="app-icon" />}
            >
                <NavbarMenuLink
                    href={server_page_url("/help/")}
                    external
                    icon={<HelpIcon class="navbar-menu-item-icon" />}
                    label={$t({defaultMessage: "Help center"})}
                />
                <NavbarMenuButton
                    icon={<KeyboardIcon class="navbar-menu-item-icon" />}
                    label={$t({defaultMessage: "Keyboard shortcuts"})}
                    on_click={() => {
                        overlay.open("keyboard-shortcuts");
                    }}
                />
                <NavbarMenuButton
                    icon={<EditIcon class="navbar-menu-item-icon" />}
                    label={$t({defaultMessage: "Message formatting"})}
                    on_click={() => {
                        overlay.open("message-formatting");
                    }}
                />
                <NavbarMenuButton
                    icon={<SearchIcon class="navbar-menu-item-icon" />}
                    label={$t({defaultMessage: "Search filters"})}
                    on_click={() => {
                        overlay.open("search-filters");
                    }}
                />
                <NavbarMenuButton
                    icon={<InfoIcon class="navbar-menu-item-icon" />}
                    label={$t({defaultMessage: "About Zulip"})}
                    on_click={() => {
                        set_about_open(true);
                    }}
                />
            </NavbarMenu>
            <Show when={about_open()}>
                <AboutZulipDialog
                    on_close={() => {
                        set_about_open(false);
                    }}
                />
            </Show>
        </>
    );
}

export function GearMenu(): JSX.Element {
    const {state} = use_app();
    const server_page_url = use_server_page_url();
    return (
        <NavbarMenu
            label={$t({defaultMessage: "Main menu"})}
            button_class="navbar-icon-button gear-menu-button"
            menu_class="gear-menu"
            button={<GearIcon class="app-icon" />}
            header={
                <div class="gear-menu-header">
                    <div class="gear-menu-realm-name">{state.realm.realm_name}</div>
                    <div class="gear-menu-realm-url">{state.realm.realm_url}</div>
                </div>
            }
        >
            <NavbarMenuLink
                href="#organization"
                icon={<SettingsIcon name="building" class="navbar-menu-item-icon" />}
                label={$t({defaultMessage: "Organization settings"})}
            />
            <NavbarMenuLink
                href="#settings"
                icon={<GearIcon class="navbar-menu-item-icon" />}
                label={$t({defaultMessage: "Personal settings"})}
            />
            <NavbarMenuSeparator />
            <NavbarMenuLink
                href={APPS_PAGE_URL}
                external
                icon={<MonitorIcon class="navbar-menu-item-icon" />}
                label={$t({defaultMessage: "Desktop & mobile apps"})}
            />
            <NavbarMenuLink
                href={server_page_url("/integrations/")}
                external
                icon={<GitPullRequestIcon class="navbar-menu-item-icon" />}
                label={$t({defaultMessage: "Integrations"})}
            />
            <NavbarMenuLink
                href={server_page_url("/api/")}
                external
                icon={<FileTextIcon class="navbar-menu-item-icon" />}
                label={$t({defaultMessage: "API documentation"})}
            />
        </NavbarMenu>
    );
}
