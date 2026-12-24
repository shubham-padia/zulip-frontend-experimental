// The tabs at the bottom of a phone's main screens, for a thumb to
// reach: Inbox, Recent, Channels, which is the left sidebar's content
// on the whole screen, Mentions, and You, with what the personal menu
// has on wide screens, the organization and help.

import "./phone_tabs.css";

import type {JSX} from "@solidjs/web";
import type {Component} from "solid-js";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {HashtagIcon, mentions_icon, navigation_icons} from "../icons.tsx";
import {use_long_press_menus} from "../left_sidebar/long_press_menus.ts";
import {SidebarPopoverButton} from "../popovers/sidebar_popover_buttons.tsx";
import {has_view_menu} from "../popovers/view_popover_data.ts";
import {use_app} from "../state/app_context.ts";
import {shared_unread_counts} from "../state/unread_counts.ts";

import {GearMenu, HelpMenu} from "./navbar_menus.tsx";
import {PersonalAvatar} from "./personal_account.tsx";

export type PhoneTab = "inbox" | "recent" | "channels" | "mentions" | "you";

function TabCount(props: {count: number}): JSX.Element {
    return (
        <Show when={props.count > 0}>
            <span class="phone-tab-count">
                <bdi>{props.count > 99 ? "99+" : props.count}</bdi>
                <span class="visually-hidden"> {$t({defaultMessage: "Unread"})}</span>
            </span>
        </Show>
    );
}

// A tab that is a link to a view. A long press opens the view's menu.
function ViewTab(props: {
    view: "inbox" | "recent" | "mentions";
    href: string;
    label: string;
    icon: Component<{class: string}>;
    // How many unread messages the view has.
    count?: number;
    current: boolean;
    on_open: () => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <span class="phone-tab-item">
            <a
                class={["phone-tab", {"phone-tab-current": props.current}]}
                href={props.href}
                aria-current={props.current ? "page" : undefined}
                onClick={() => {
                    props.on_open();
                }}
            >
                <span class="phone-tab-icon">
                    {props.icon({class: "app-icon"})}
                    <TabCount count={props.count ?? 0} />
                </span>
                {props.label}
            </a>
            <Show when={!state.is_spectator && has_view_menu(state, props.view, 0)}>
                <SidebarPopoverButton target={{kind: "view", view: props.view}} />
            </Show>
        </span>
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
    you_button_ref: (element: HTMLButtonElement) => void;
    you_page_id: string;
    on_you: () => void;
    // The menus that the You tab's page opens.
    help_menu_ref: (element: HTMLElement) => void;
    gear_menu_ref: (element: HTMLElement) => void;
    // For the tab of the view that lies under the list of channels.
    on_view: () => void;
}): JSX.Element {
    const {state} = use_app();
    const {counts, mentions} = shared_unread_counts(state);
    let nav: HTMLElement | undefined;
    use_long_press_menus(() => nav);
    return (
        <nav
            ref={(element) => {
                nav = element;
            }}
            class={["phone-tabs frame-colors", {"phone-tabs-hidden": !props.shown}]}
            aria-label={$t({defaultMessage: "Views"})}
        >
            <Show when={!state.is_spectator}>
                <ViewTab
                    view="inbox"
                    href="#inbox"
                    label={$t({defaultMessage: "Inbox"})}
                    icon={navigation_icons.inbox}
                    count={counts().combined_feed}
                    current={props.current === "inbox"}
                    on_open={props.on_view}
                />
            </Show>
            <ViewTab
                view="recent"
                href="#recent"
                label={$t({defaultMessage: "Recent"})}
                icon={navigation_icons.recent}
                current={props.current === "recent"}
                on_open={props.on_view}
            />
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
                <ViewTab
                    view="mentions"
                    href="#narrow/is/mentioned"
                    label={$t({defaultMessage: "Mentions"})}
                    icon={mentions_icon(mentions().count)}
                    count={mentions().count}
                    current={props.current === "mentions"}
                    on_open={props.on_view}
                />
                <button
                    ref={(element) => {
                        props.you_button_ref(element);
                    }}
                    type="button"
                    class={["phone-tab", {"phone-tab-current": props.current === "you"}]}
                    aria-expanded={props.current === "you" ? "true" : "false"}
                    aria-controls={props.you_page_id}
                    onClick={() => {
                        props.on_you();
                    }}
                >
                    <PersonalAvatar class="personal-avatar-navbar" />
                    {$t({defaultMessage: "You"})}
                </button>
            </Show>
            {/* A spectator has no personal menu, so both are tabs. */}
            <div class={state.is_spectator ? "phone-tabs-menus" : "phone-tabs-hidden-menus"}>
                <HelpMenu
                    tab_label={state.is_spectator ? $t({defaultMessage: "Help"}) : undefined}
                    menu_ref={props.help_menu_ref}
                />
                <GearMenu
                    tab_label={state.is_spectator ? $t({defaultMessage: "Settings"}) : undefined}
                    menu_ref={props.gear_menu_ref}
                    loads_appearance_controls={props.loads_appearance_controls}
                />
            </div>
        </nav>
    );
}
