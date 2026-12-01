import "./navbar.css";

import type {JSX} from "@solidjs/web";
import {Show, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {PanelLeftIcon, UsersIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";

import {NarrowTitle} from "./narrow_title.tsx";

// The menu under the realm icon. It is a popover, so the browser
// closes it on Escape and on a click outside.
function RealmMenu(): JSX.Element {
    const {state, actions} = use_app();
    const menu_id = createUniqueId();
    let button: HTMLButtonElement | undefined;

    const place_menu = (event: Event): void => {
        if (!(event.currentTarget instanceof HTMLElement) || button === undefined) {
            return;
        }
        const rect = button.getBoundingClientRect();
        event.currentTarget.style.setProperty("top", `${rect.bottom + 4}px`);
        event.currentTarget.style.setProperty("left", `${rect.left}px`);
    };

    return (
        <>
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class="realm-menu-button"
                popovertarget={menu_id}
            >
                <img class="realm-icon" src={state.realm.realm_icon_url} alt="" />
                <span class="realm-name">{state.realm.realm_name}</span>
            </button>
            <div
                ref={(element) => {
                    element.addEventListener("beforetoggle", place_menu);
                }}
                id={menu_id}
                class="realm-menu"
                popover="auto"
            >
                <div class="realm-menu-user">
                    <span class="realm-menu-user-name">
                        {state.users[state.current_user_id]?.full_name}
                    </span>
                    <span class="realm-menu-user-email">
                        {state.users[state.current_user_id]?.email}
                    </span>
                </div>
                <button
                    type="button"
                    class="realm-menu-item"
                    onClick={() => {
                        actions.log_out();
                    }}
                >
                    {$t({defaultMessage: "Log out"})}
                </button>
            </div>
        </>
    );
}

export function Navbar(props: {
    // Undefined for a view this client does not support yet.
    narrow: Narrow | undefined;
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
    return (
        <header class="app-navbar">
            <div class="app-navbar-inner">
                <div class="app-navbar-left">
                    <button
                        ref={(element) => {
                            props.left_toggle_button_ref(element);
                        }}
                        type="button"
                        class="left-sidebar-toggle-button"
                        aria-label={$t({defaultMessage: "Channels and topics"})}
                        aria-expanded={props.left_sidebar_open ? "true" : "false"}
                        aria-controls={props.left_sidebar_id}
                        onClick={() => {
                            props.on_toggle_left_sidebar();
                        }}
                    >
                        <PanelLeftIcon class="app-icon" />
                    </button>
                    <RealmMenu />
                </div>
                <div class="app-navbar-middle">
                    <Show when={props.narrow}>{(narrow) => <NarrowTitle narrow={narrow()} />}</Show>
                </div>
                <Show when={props.right_sidebar}>
                    {(right_sidebar) => (
                        <button
                            ref={(element) => {
                                right_sidebar().toggle_button_ref(element);
                            }}
                            type="button"
                            class="right-sidebar-toggle-button"
                            aria-label={$t({defaultMessage: "Users"})}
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
        </header>
    );
}
