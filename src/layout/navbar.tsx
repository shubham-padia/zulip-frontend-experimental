import "./navbar.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../i18n.ts";
import {LogInIcon, PanelLeftIcon, UsersIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {SearchBox} from "../search/search_box.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";

import {NarrowTitle} from "./narrow_title.tsx";
import {NavbarBackButton} from "./navbar_back_button.tsx";
import {GearMenu, HelpMenu} from "./navbar_menus.tsx";
import {PersonalMenu} from "./personal_menu.tsx";
import {RealmIcon} from "./realm_icon.tsx";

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
        <header class="app-navbar">
            <div class="app-navbar-inner">
                <div class="app-navbar-left">
                    <button
                        ref={(element) => {
                            props.left_toggle_button_ref(element);
                        }}
                        type="button"
                        class="navbar-icon-button left-sidebar-toggle-button"
                        aria-label={$t({defaultMessage: "Channels and topics"})}
                        data-tooltip={
                            props.left_sidebar_open
                                ? $t({defaultMessage: "Hide left sidebar"})
                                : $t({defaultMessage: "Show left sidebar"})
                        }
                        data-tooltip-hotkey={props.left_sidebar_open ? undefined : "Q"}
                        aria-expanded={props.left_sidebar_open ? "true" : "false"}
                        aria-controls={props.left_sidebar_id}
                        onClick={() => {
                            props.on_toggle_left_sidebar();
                        }}
                    >
                        <PanelLeftIcon class="app-icon" />
                    </button>
                    <Show when={props.narrow}>
                        {(narrow) => (
                            <NavbarBackButton
                                narrow={narrow()}
                                history_depth={props.history_depth}
                            />
                        )}
                    </Show>
                    {/* As in Zulip, the organization's logo leads to the
                        home view. */}
                    <a class="navbar-brand" href="#">
                        <RealmIcon
                            class="navbar-brand-icon"
                            icon_url={state.realm.realm_icon_url}
                            uploaded={
                                read_setting(
                                    state.settings_data,
                                    "realm_icon_source",
                                    z.string(),
                                ) === "U"
                            }
                            realm_name={state.realm.realm_name}
                        />
                        <span dir="auto" class="navbar-brand-name">
                            {state.realm.realm_name}
                        </span>
                    </a>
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
                            <button
                                ref={(element) => {
                                    right_sidebar().toggle_button_ref(element);
                                }}
                                type="button"
                                class="navbar-icon-button right-sidebar-toggle-button"
                                aria-label={$t({defaultMessage: "Users"})}
                                data-tooltip={
                                    right_sidebar().open
                                        ? $t({defaultMessage: "Hide user list"})
                                        : $t({defaultMessage: "Show user list"})
                                }
                                data-tooltip-hotkey={right_sidebar().open ? undefined : "W"}
                                aria-expanded={right_sidebar().open ? "true" : "false"}
                                aria-controls={right_sidebar().id}
                                onClick={() => {
                                    right_sidebar().on_toggle();
                                }}
                            >
                                <UsersIcon class="app-icon" />
                            </button>
                        )}
                    </Show>
                </div>
            </div>
        </header>
    );
}
