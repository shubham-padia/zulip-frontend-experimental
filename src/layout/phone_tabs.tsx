// The tabs at the bottom of a phone's main screens, for a thumb to
// reach: Inbox, Recent, Channels, which is the left sidebar's content
// on the whole screen, Mentions, and You, with the personal menu, the
// settings and help.

import "./phone_tabs.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {GearIcon, HashtagIcon, HelpIcon, navigation_icons} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {shared_unread_counts} from "../state/unread_counts.ts";

import {NavbarMenuButton} from "./navbar_menu.tsx";
import {GearMenu, HelpMenu} from "./navbar_menus.tsx";
import {PersonalMenu} from "./personal_menu.tsx";

export type PhoneTab = "inbox" | "recent" | "channels" | "mentions";

function TabCount(props: {count: number}): JSX.Element {
    return (
        <Show when={props.count > 0}>
            <span class="phone-tab-count">
                {props.count > 99 ? "99+" : props.count}
                <span class="visually-hidden"> {$t({defaultMessage: "unread"})}</span>
            </span>
        </Show>
    );
}

export function PhoneTabs(props: {
    // Undefined on the home view when it has no tab.
    current: PhoneTab | undefined;
    // Without them, in a conversation, the menus still open by their
    // hotkeys.
    shown: boolean;
    sidebar_id: string;
    loads_appearance_controls: boolean;
    channels_button_ref: (element: HTMLButtonElement) => void;
    on_channels: () => void;
    // For the tab of the view that lies under the list of channels.
    on_view: () => void;
}): JSX.Element {
    const {state} = use_app();
    const {counts, mentions} = shared_unread_counts(state);
    let help_menu: HTMLElement | undefined;
    let gear_menu: HTMLElement | undefined;
    const view_tab = (
        tab: PhoneTab,
        href: string,
        label: string,
        icon: JSX.Element,
    ): JSX.Element => (
        <a
            class={["phone-tab", {"phone-tab-current": props.current === tab}]}
            href={href}
            aria-current={props.current === tab ? "page" : undefined}
            onClick={() => {
                props.on_view();
            }}
        >
            <span class="phone-tab-icon">{icon}</span>
            {label}
        </a>
    );
    return (
        <nav
            class={["phone-tabs frame-colors", {"phone-tabs-hidden": !props.shown}]}
            aria-label={$t({defaultMessage: "Main views"})}
        >
            <Show when={!state.is_spectator}>
                {view_tab(
                    "inbox",
                    "#inbox",
                    $t({defaultMessage: "Inbox"}),
                    <>
                        <navigation_icons.inbox class="app-icon" />
                        <TabCount count={counts().combined_feed} />
                    </>,
                )}
            </Show>
            {view_tab(
                "recent",
                "#recent",
                $t({defaultMessage: "Recent"}),
                <navigation_icons.recent class="app-icon" />,
            )}
            <button
                ref={(element) => {
                    props.channels_button_ref(element);
                }}
                type="button"
                class={[
                    "phone-tab",
                    "left-sidebar-toggle-button",
                    {"phone-tab-current": props.current === "channels"},
                ]}
                aria-label={$t({defaultMessage: "Channels and topics"})}
                aria-expanded={props.current === "channels" ? "true" : "false"}
                aria-controls={props.sidebar_id}
                onClick={() => {
                    props.on_channels();
                }}
            >
                <span class="phone-tab-icon">
                    <HashtagIcon class="app-icon" />
                </span>
                {$t({defaultMessage: "Channels"})}
            </button>
            <Show when={!state.is_spectator}>
                {view_tab(
                    "mentions",
                    "#narrow/is/mentioned",
                    $t({defaultMessage: "Mentions"}),
                    <>
                        <navigation_icons.mentions class="app-icon" />
                        <TabCount count={mentions().count} />
                    </>,
                )}
                <PersonalMenu
                    loads_appearance_controls={props.loads_appearance_controls}
                    tab_label={$t({defaultMessage: "You"})}
                >
                    <NavbarMenuButton
                        icon={<GearIcon class="popover-menu-item-icon" />}
                        label={$t({defaultMessage: "Organization"})}
                        on_click={() => {
                            gear_menu?.showPopover();
                        }}
                    />
                    <NavbarMenuButton
                        icon={<HelpIcon class="popover-menu-item-icon" />}
                        label={$t({defaultMessage: "Help"})}
                        on_click={() => {
                            help_menu?.showPopover();
                        }}
                    />
                </PersonalMenu>
            </Show>
            {/* A spectator has no personal menu, so both are tabs. */}
            <div class={state.is_spectator ? "phone-tabs-menus" : "phone-tabs-hidden-menus"}>
                <HelpMenu
                    menu_ref={(element) => {
                        help_menu = element;
                    }}
                />
                <GearMenu
                    menu_ref={(element) => {
                        gear_menu = element;
                    }}
                    loads_appearance_controls={props.loads_appearance_controls}
                />
            </div>
        </nav>
    );
}
