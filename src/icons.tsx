// Line icons from Lucide (see THIRDPARTY), the style of the Frosted
// look. They are drawn inline so that they take the text color, and
// hidden from screen readers; the controls that hold them carry
// labels.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import type {Channel} from "./state/types.ts";

type IconProps = {class: string};

// Each icon also gets the class Zulip's icon font gives the same
// icon, such as zulip-icon-hashtag, so styles and tests can tell
// them apart.
function Icon(props: IconProps & {icon_class: string; children: JSX.Element}): JSX.Element {
    return (
        <svg
            class={[props.class, props.icon_class]}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            {props.children}
        </svg>
    );
}

export function HashtagIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-hashtag">
            <path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18" />
        </Icon>
    );
}

export function LockIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-lock">
            <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </Icon>
    );
}

export function GlobeIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-globe">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20" />
        </Icon>
    );
}

// The icon of a channel's privacy, as in Zulip: a lock for a private
// channel, a globe for a web-public one, and a hashtag otherwise.
export function ChannelIcon(props: IconProps & {channel: Channel}): JSX.Element {
    return (
        <Show
            when={props.channel.invite_only}
            fallback={
                <Show
                    when={props.channel.is_web_public}
                    fallback={<HashtagIcon class={props.class} />}
                >
                    <GlobeIcon class={props.class} />
                </Show>
            }
        >
            <LockIcon class={props.class} />
        </Show>
    );
}

export function AllMessagesIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-all-messages">
            <path d="M17 6.1H3M21 12.1H3M15.1 18H3" />
        </Icon>
    );
}

export function DirectMessageIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-message-square">
            <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
        </Icon>
    );
}

export function ChevronDownIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-chevron-down">
            <path d="m6 9 6 6 6-6" />
        </Icon>
    );
}

export function ChevronRightIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-chevron-right">
            <path d="m9 18 6-6-6-6" />
        </Icon>
    );
}

export function PanelLeftIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-panel-left">
            <rect width="18" height="18" x="3" y="3" rx="2" />
            <path d="M9 3v18" />
        </Icon>
    );
}

export function SendIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-send">
            <path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" />
            <path d="m21.854 2.147-10.94 10.939" />
        </Icon>
    );
}

export function UserGroupIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-user-group">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </Icon>
    );
}

export function BotIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-bot">
            <path d="M12 8V4H8" />
            <rect width="16" height="12" x="4" y="8" rx="2" />
            <path d="M2 14h2M20 14h2M15 13v2M9 13v2" />
        </Icon>
    );
}

export function CornerDownRightIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-corner-down-right">
            <path d="m15 10 5 5-5 5" />
            <path d="M4 4v7a4 4 0 0 0 4 4h12" />
        </Icon>
    );
}

export function CloseIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-close">
            <path d="M18 6 6 18M6 6l12 12" />
        </Icon>
    );
}

export function SearchIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-search">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
        </Icon>
    );
}

// The icons of the emoji picker's categories, as Zulip's: a star for
// frequently used emoji, and a cog for custom emoji.
export function EmojiCategoryIcon(props: IconProps & {category: string}): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-emoji-category">
            <Switch>
                <Match when={props.category === "Frequently used"}>
                    <path d="M11.5 2.3a.5.5 0 0 1 1 0l2.3 4.7a2.1 2.1 0 0 0 1.6 1.2l5.2.7a.5.5 0 0 1 .3.9l-3.8 3.7a2.1 2.1 0 0 0-.6 1.9l.9 5.1a.5.5 0 0 1-.8.6l-4.6-2.4a2.1 2.1 0 0 0-2 0L6.4 21a.5.5 0 0 1-.8-.6l.9-5.1a2.1 2.1 0 0 0-.6-1.9L2.2 9.8a.5.5 0 0 1 .3-.9l5.1-.7a2.1 2.1 0 0 0 1.6-1.2z" />
                </Match>
                <Match when={props.category === "Smileys & Emotion"}>
                    <circle cx="12" cy="12" r="10" />
                    <path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
                </Match>
                <Match when={props.category === "People & Body"}>
                    <path d="M7 10v12M15 5.9 14 10h5.8a2 2 0 0 1 1.9 2.6l-2.3 8a2 2 0 0 1-1.9 1.4H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.8a2 2 0 0 0 1.8-1.1L12 2a3.1 3.1 0 0 1 3 3.9" />
                </Match>
                <Match when={props.category === "Animals & Nature"}>
                    <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10" />
                    <path d="M2 21c0-3 1.9-5.4 5.1-6C9.5 14.5 12 13 13 12" />
                </Match>
                <Match when={props.category === "Food & Drink"}>
                    <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3m0 0v7" />
                </Match>
                <Match when={props.category === "Activities"}>
                    <circle cx="12" cy="12" r="10" />
                    <path d="m4.9 4.9 14.2 14.2M2 12h20M12 2a15 15 0 0 1 0 20" />
                </Match>
                <Match when={props.category === "Travel & Places"}>
                    <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2M9 17h6" />
                    <circle cx="7" cy="17" r="2" />
                    <circle cx="17" cy="17" r="2" />
                </Match>
                <Match when={props.category === "Objects"}>
                    <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4" />
                </Match>
                <Match when={props.category === "Symbols"}>
                    <path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18" />
                </Match>
                <Match when={props.category === "Flags"}>
                    <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7" />
                </Match>
                <Match when={props.category === "Custom"}>
                    <circle cx="12" cy="12" r="3" />
                    <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" />
                </Match>
            </Switch>
        </Icon>
    );
}
