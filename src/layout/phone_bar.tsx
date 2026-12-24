// The bar at the top of a phone's screen: a large title over the
// screens that the tabs at the bottom lead to, and in a conversation
// its name, with a button to go back and a menu with the rest. Over
// the results of a search, the search takes the place of the name.

import "./phone_bar.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createMemo} from "solid-js";

import {ChannelColorIcon} from "../channels/channel_color_icon.tsx";
import {can_create_channels} from "../channels/channel_permissions.ts";
import {channels_settings_section_url, new_channel_hash} from "../channels/channels_route.ts";
import {$t} from "../i18n.ts";
import {
    ArrowLeftIcon,
    EditIcon,
    GearIcon,
    HashtagIcon,
    LogInIcon,
    MessageSquareIcon,
    MoreVerticalIcon,
    PlusIcon,
    UsersIcon,
} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {is_popover_open_from, toggle_popover} from "../popovers/popover_state.ts";
import {is_search_narrow} from "../search/filter_narrow_text.ts";
import {SearchBox} from "../search/search_box.tsx";
import type {SearchContents} from "../search/search_contents.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import type {ChannelInfo} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";

import {narrow_name} from "./narrow_title.tsx";
import {NavbarBackButton} from "./navbar_back_button.tsx";
import {NavbarMenu, NavbarMenuButton, NavbarMenuLink} from "./navbar_menu.tsx";

function open_conversation_menu(narrow: Narrow, anchor: HTMLElement): void {
    if (narrow.kind === "topic") {
        toggle_popover({
            kind: "topic",
            channel_id: narrow.channel_id,
            topic: narrow.topic,
            anchor,
            placement: "bottom-start",
        });
    } else if (narrow.kind === "channel") {
        toggle_popover({
            kind: "channel",
            channel_id: narrow.channel_id,
            context: "navbar",
            anchor,
            placement: "bottom-start",
        });
    }
}

// The conversation's name, which opens the menu of a topic or a
// channel, over the name of the topic's channel.
function ConversationTitle(props: {
    narrow: Narrow;
    button_ref: (element: HTMLButtonElement) => void;
}): JSX.Element {
    const {state} = use_app();
    const channel = createMemo((): ChannelInfo | undefined =>
        props.narrow.kind === "topic" || props.narrow.kind === "channel"
            ? find_channel(state, props.narrow.channel_id)
            : undefined,
    );
    const name = (): string =>
        props.narrow.kind === "topic" && channel() !== undefined
            ? get_final_topic_display_name(props.narrow.topic, state.realm)
            : channel() === undefined
              ? narrow_name(props.narrow, state)
              : (channel()?.name ?? "");
    const topic_is_empty = (): boolean =>
        props.narrow.kind === "topic" && props.narrow.topic === "";
    let button: HTMLButtonElement | undefined;
    return (
        <h1 class="phone-bar-title">
            <Show
                when={channel()}
                fallback={
                    <span dir="auto" class="phone-bar-name">
                        {name()}
                    </span>
                }
            >
                {(channel) => (
                    <button
                        ref={(element) => {
                            button = element;
                            props.button_ref(element);
                        }}
                        type="button"
                        class="phone-bar-title-button"
                        aria-haspopup="menu"
                        aria-expanded={is_popover_open_from(button) ? "true" : "false"}
                        onClick={(event) => {
                            open_conversation_menu(props.narrow, event.currentTarget);
                        }}
                    >
                        <span class="phone-bar-name-line">
                            <Show when={props.narrow.kind === "channel"}>
                                <ChannelColorIcon
                                    class="phone-bar-channel-icon"
                                    icon_class="app-icon"
                                    channel={channel()}
                                />
                            </Show>
                            <span
                                dir="auto"
                                class={[
                                    "phone-bar-name",
                                    {"phone-bar-name-empty": topic_is_empty()},
                                ]}
                            >
                                {name()}
                            </span>
                        </span>
                        <Show when={props.narrow.kind === "topic"}>
                            <span class="phone-bar-channel">
                                <ChannelColorIcon
                                    class="phone-bar-channel-icon"
                                    icon_class="app-icon"
                                    channel={channel()}
                                />
                                <span dir="auto" class="phone-bar-channel-name">
                                    {channel().name}
                                </span>
                            </span>
                        </Show>
                    </button>
                )}
            </Show>
        </h1>
    );
}

// What a phone's Channels tab can add: messages and channels.
function AddMenu(props: {
    // Undefined where the view under the screen takes no messages.
    on_new_message: (() => void) | undefined;
    on_new_direct_message: () => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <NavbarMenu
            label={$t({defaultMessage: "Add"})}
            button_class="navbar-icon-button phone-bar-add-button"
            menu_class="phone-bar-menu"
            button={<PlusIcon class="app-icon" />}
        >
            <Show when={props.on_new_message}>
                {(on_new_message) => (
                    <NavbarMenuButton
                        icon={EditIcon}
                        label={$t({defaultMessage: "New message"})}
                        on_click={on_new_message()}
                    />
                )}
            </Show>
            <NavbarMenuButton
                icon={MessageSquareIcon}
                label={$t({defaultMessage: "New direct message"})}
                on_click={props.on_new_direct_message}
            />
            <Show when={can_create_channels(state)}>
                <NavbarMenuLink
                    href={new_channel_hash}
                    icon={PlusIcon}
                    label={$t({defaultMessage: "New channel"})}
                />
            </Show>
            <NavbarMenuLink
                href={channels_settings_section_url("available")}
                icon={HashtagIcon}
                label={$t({defaultMessage: "Browse channels"})}
            />
        </NavbarMenu>
    );
}

export function PhoneBar(props: {
    // The large title of a screen with the tabs, or undefined in a
    // conversation.
    title: string | undefined;
    // Leaves out the buttons, on a screen without messages.
    is_only_title: boolean;
    // What a conversation's bar names, unless view_name does.
    narrow: Narrow | undefined;
    view_name: string | undefined;
    // What the search field starts from.
    search_narrow: Narrow | undefined;
    on_search: (start: SearchContents) => void;
    steps_to_view_before: number;
    can_start_message: boolean;
    on_new_message: () => void;
    // On the screen of the channels and direct messages, what its button
    // to add something also makes.
    on_new_direct_message: (() => void) | undefined;
    // Undefined when the organization has no user list.
    user_list:
        | {
              open: boolean;
              id: string;
              button_ref: (element: HTMLElement) => void;
              on_toggle: () => void;
          }
        | undefined;
}): JSX.Element {
    const {state, actions} = use_app();
    let title_button: HTMLButtonElement | undefined;
    const channel_narrow = (): Extract<Narrow, {kind: "topic" | "channel"}> | undefined =>
        props.narrow?.kind === "topic" || props.narrow?.kind === "channel"
            ? props.narrow
            : undefined;
    const shows_search = (): boolean =>
        props.title === undefined &&
        props.user_list?.open !== true &&
        props.search_narrow?.kind === "filter" &&
        is_search_narrow(props.search_narrow.terms, state);
    return (
        <header
            class={[
                "phone-bar frame-colors",
                {
                    "phone-bar-main": props.title !== undefined && props.user_list?.open !== true,
                    "phone-bar-with-search": shows_search(),
                    "phone-bar-only-title": props.is_only_title,
                },
            ]}
        >
            <Switch
                fallback={
                    <>
                        <NavbarBackButton
                            narrow={props.narrow}
                            steps_to_view_before={props.steps_to_view_before}
                        />
                        <Show
                            when={props.narrow}
                            fallback={
                                <h1 class="phone-bar-title">
                                    <span class="phone-bar-name">{props.view_name}</span>
                                </h1>
                            }
                        >
                            {(narrow) => (
                                <ConversationTitle
                                    narrow={narrow()}
                                    button_ref={(element) => {
                                        title_button = element;
                                    }}
                                />
                            )}
                        </Show>
                    </>
                }
            >
                <Match when={props.user_list?.open === true}>
                    <button
                        type="button"
                        class="navbar-icon-button navbar-back-button"
                        aria-label={$t({defaultMessage: "Back"})}
                        onClick={() => {
                            props.user_list?.on_toggle();
                        }}
                    >
                        <ArrowLeftIcon class="app-icon" />
                    </button>
                    <h1 class="phone-bar-title">
                        <span class="phone-bar-name">{$t({defaultMessage: "Users"})}</span>
                    </h1>
                </Match>
                <Match when={props.title}>
                    {(title) => <h1 class="phone-bar-large-title">{title()}</h1>}
                </Match>
            </Switch>
            <Show when={state.is_spectator}>
                <button type="button" class="navbar-log-in-button" onClick={actions.log_in}>
                    <LogInIcon class="app-icon navbar-log-in-icon" />
                    <span>{$t({defaultMessage: "Log in"})}</span>
                </button>
            </Show>
            <SearchBox narrow={props.search_narrow} on_open={props.on_search} />
            <Switch>
                <Match when={props.on_new_direct_message}>
                    {(on_new_direct_message) => (
                        <AddMenu
                            on_new_message={
                                props.can_start_message ? props.on_new_message : undefined
                            }
                            on_new_direct_message={on_new_direct_message()}
                        />
                    )}
                </Match>
                <Match
                    when={
                        props.title !== undefined && props.can_start_message && !props.is_only_title
                    }
                >
                    <button
                        type="button"
                        class="navbar-icon-button"
                        aria-label={$t({defaultMessage: "New message"})}
                        onClick={() => {
                            props.on_new_message();
                        }}
                    >
                        <EditIcon class="app-icon" />
                    </button>
                </Match>
            </Switch>
            <Show
                when={props.title === undefined}
                fallback={
                    <Show when={!props.is_only_title && props.user_list}>
                        {(user_list) => (
                            <button
                                ref={(element) => {
                                    user_list().button_ref(element);
                                }}
                                type="button"
                                class="navbar-icon-button right-sidebar-toggle-button"
                                aria-label={$t({defaultMessage: "Users"})}
                                aria-expanded={user_list().open ? "true" : "false"}
                                aria-controls={user_list().id}
                                onClick={() => {
                                    user_list().on_toggle();
                                }}
                            >
                                <UsersIcon class="app-icon" />
                            </button>
                        )}
                    </Show>
                }
            >
                <Show when={!state.is_spectator || channel_narrow() !== undefined}>
                    <NavbarMenu
                        label={$t({defaultMessage: "Actions"})}
                        button_class="navbar-icon-button phone-bar-more-button"
                        menu_class="phone-bar-menu"
                        button={<MoreVerticalIcon class="app-icon" />}
                    >
                        <Show when={channel_narrow()}>
                            {(narrow) => (
                                <NavbarMenuButton
                                    icon={MoreVerticalIcon}
                                    label={
                                        narrow().kind === "topic"
                                            ? $t({defaultMessage: "Topic actions"})
                                            : $t({defaultMessage: "Channel actions"})
                                    }
                                    on_click={() => {
                                        if (title_button !== undefined) {
                                            open_conversation_menu(narrow(), title_button);
                                        }
                                    }}
                                />
                            )}
                        </Show>
                        <Show when={props.user_list}>
                            {(user_list) => (
                                <NavbarMenuButton
                                    icon={UsersIcon}
                                    label={$t({defaultMessage: "Users"})}
                                    on_click={() => {
                                        user_list().on_toggle();
                                    }}
                                />
                            )}
                        </Show>
                        <Show when={!state.is_spectator}>
                            <NavbarMenuLink
                                href="#settings"
                                icon={GearIcon}
                                label={$t({defaultMessage: "Settings"})}
                            />
                        </Show>
                    </NavbarMenu>
                </Show>
            </Show>
        </header>
    );
}
