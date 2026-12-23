import "./navbar.css";

import type {JSX} from "@solidjs/web";
import type {Component} from "solid-js";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {LogInIcon, PanelLeftIcon, UsersIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {SearchBox} from "../search/search_box.tsx";
import {use_app} from "../state/app_context.ts";

import {NarrowTitle} from "./narrow_title.tsx";
import {NavbarBackButton} from "./navbar_back_button.tsx";
import {GearMenu, HelpMenu} from "./navbar_menus.tsx";
import {PersonalMenu} from "./personal_menu.tsx";
import {RealmBrand} from "./realm_brand.tsx";

function SidebarToggleButton(props: {
    ref: (element: HTMLButtonElement) => void;
    class: string;
    label: string;
    tooltip: string;
    // The hotkey that opens the sidebar.
    hotkey: string;
    icon: Component<{class: string}>;
    sidebar_open: boolean;
    sidebar_id: string;
    on_toggle: () => void;
}): JSX.Element {
    return (
        <button
            ref={(element) => {
                props.ref(element);
            }}
            type="button"
            class={["navbar-icon-button", props.class]}
            aria-label={props.label}
            data-tooltip={props.tooltip}
            data-tooltip-hotkey={props.sidebar_open ? undefined : props.hotkey}
            aria-expanded={props.sidebar_open ? "true" : "false"}
            aria-controls={props.sidebar_id}
            onClick={() => {
                props.on_toggle();
            }}
        >
            {props.icon({class: "app-icon"})}
        </button>
    );
}

export function Navbar(props: {
    // Undefined for a view that is not a narrow.
    narrow: Narrow | undefined;
    // The title of such a view, such as Inbox.
    view_title?: JSX.Element;
    // How many of the browser's history entries before this one are
    // this app's, for the back button.
    history_depth: number;
    loads_appearance_controls: boolean;
    left_sidebar_open: boolean;
    left_sidebar_id: string;
    left_toggle_button_ref: (element: HTMLButtonElement) => void;
    on_toggle_left_sidebar: () => void;
    // Undefined when the organization has no user list.
    right_sidebar:
        | {
              open: boolean;
              id: string;
              toggle_button_ref: (element: HTMLButtonElement) => void;
              on_toggle: () => void;
          }
        | undefined;
}): JSX.Element {
    const {state, actions} = use_app();
    return (
        <header class="app-navbar frame-colors">
            <div class="app-navbar-inner">
                <div class="app-navbar-left">
                    <SidebarToggleButton
                        ref={(element) => {
                            props.left_toggle_button_ref(element);
                        }}
                        class="left-sidebar-toggle-button"
                        label={$t({defaultMessage: "Channels and topics"})}
                        tooltip={
                            props.left_sidebar_open
                                ? $t({defaultMessage: "Hide left sidebar"})
                                : $t({defaultMessage: "Show left sidebar"})
                        }
                        hotkey="Q"
                        icon={PanelLeftIcon}
                        sidebar_open={props.left_sidebar_open}
                        sidebar_id={props.left_sidebar_id}
                        on_toggle={() => {
                            props.on_toggle_left_sidebar();
                        }}
                    />
                    <Show when={props.narrow}>
                        {(narrow) => (
                            <NavbarBackButton
                                narrow={narrow()}
                                history_depth={props.history_depth}
                            />
                        )}
                    </Show>
                    <RealmBrand />
                </div>
                <div class="app-navbar-middle">
                    <Show when={props.narrow} fallback={props.view_title}>
                        {(narrow) => <NarrowTitle narrow={narrow()} />}
                    </Show>
                </div>
                <SearchBox narrow={props.narrow} />
                <div class="app-navbar-right">
                    <Show when={state.is_spectator}>
                        <button
                            type="button"
                            class="navbar-log-in-button"
                            aria-label={$t({defaultMessage: "Log in"})}
                            onClick={actions.log_in}
                        >
                            <LogInIcon class="app-icon navbar-log-in-icon" />
                            <span class="navbar-log-in-label">
                                {$t({defaultMessage: "Log in"})}
                            </span>
                        </button>
                    </Show>
                    <HelpMenu />
                    <GearMenu loads_appearance_controls={props.loads_appearance_controls} />
                    <Show when={!state.is_spectator}>
                        <PersonalMenu loads_appearance_controls={props.loads_appearance_controls} />
                    </Show>
                    <Show when={props.right_sidebar}>
                        {(right_sidebar) => (
                            <SidebarToggleButton
                                ref={(element) => {
                                    right_sidebar().toggle_button_ref(element);
                                }}
                                class="right-sidebar-toggle-button"
                                label={$t({defaultMessage: "Users"})}
                                tooltip={
                                    right_sidebar().open
                                        ? $t({defaultMessage: "Hide user list"})
                                        : $t({defaultMessage: "Show user list"})
                                }
                                hotkey="W"
                                icon={UsersIcon}
                                sidebar_open={right_sidebar().open}
                                sidebar_id={right_sidebar().id}
                                on_toggle={() => {
                                    right_sidebar().on_toggle();
                                }}
                            />
                        )}
                    </Show>
                </div>
            </div>
        </header>
    );
}
