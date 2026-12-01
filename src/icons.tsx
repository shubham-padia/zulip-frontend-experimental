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

export function SearchIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-search">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
        </Icon>
    );
}

export function UsersIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-user-list">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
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

export function PlusIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-square-plus">
            <path d="M5 12h14M12 5v14" />
        </Icon>
    );
}

export function BoldIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-bold">
            <path d="M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8" />
        </Icon>
    );
}

export function ItalicIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-italic">
            <path d="M19 4h-9M14 20H5M15 4 9 20" />
        </Icon>
    );
}

export function StrikethroughIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-strikethrough">
            <path d="M16 4H9a3 3 0 0 0-2.83 4M14 12a4 4 0 0 1 0 8H6M4 12h16" />
        </Icon>
    );
}

export function LinkIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-link">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </Icon>
    );
}

export function CodeIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-code">
            <path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />
        </Icon>
    );
}

export function BulletedListIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-unordered-list">
            <path d="M3 12h.01M3 18h.01M3 6h.01M8 12h13M8 18h13M8 6h13" />
        </Icon>
    );
}

export function NumberedListIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-ordered-list">
            <path d="M10 12h11M10 18h11M10 6h11M4 10h2M4 6h1v4M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" />
        </Icon>
    );
}

export function QuoteIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-quote">
            <path d="M17 6H3M21 12H8M21 18H8M3 12v6" />
        </Icon>
    );
}

export function SpoilerIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-spoiler">
            <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
            <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
            <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
            <path d="m2 2 20 20" />
        </Icon>
    );
}

export function MathIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-math">
            <path d="M18 7V5a1 1 0 0 0-1-1H6.5a.5.5 0 0 0-.4.8l4.5 6a2 2 0 0 1 0 2.4l-4.5 6a.5.5 0 0 0 .4.8H17a1 1 0 0 0 1-1v-2" />
        </Icon>
    );
}

export function SmileIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-smile-bigger">
            <circle cx="12" cy="12" r="10" />
            <path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
        </Icon>
    );
}

export function PreviewIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-preview">
            <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
            <circle cx="12" cy="12" r="3" />
        </Icon>
    );
}

export function AttachmentIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-attachment">
            <path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551" />
        </Icon>
    );
}

export function RetryIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-refresh-cw">
            <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5" />
        </Icon>
    );
}

export function DismissIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-circle-x">
            <circle cx="12" cy="12" r="10" />
            <path d="m15 9-6 6M9 9l6 6" />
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

export function InboxIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-inbox">
            <path d="M22 12h-6l-2 3h-4l-2-3H2" />
            <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
        </Icon>
    );
}

export function ClockIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-recent">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 6v6l4 2" />
        </Icon>
    );
}

export function CheckIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-check">
            <path d="M20 6 9 17l-5-5" />
        </Icon>
    );
}

// The topic visibility policies' icons: the channel's default,
// unmuted, muted and followed.
export function BellIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-inherit">
            <path d="M10.27 21a2 2 0 0 0 3.46 0" />
            <path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33" />
        </Icon>
    );
}

export function BellRingIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-unmute">
            <path d="M10.27 21a2 2 0 0 0 3.46 0" />
            <path d="M22 8c0-2.3-.8-4.3-2-6M4 2C2.8 3.7 2 5.7 2 8" />
            <path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33" />
        </Icon>
    );
}

export function BellOffIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-mute">
            <path d="M10.27 21a2 2 0 0 0 3.46 0" />
            <path d="M17 17H4a1 1 0 0 1-.74-1.67C4.59 13.96 6 12.5 6 8a6 6 0 0 1 .26-1.74" />
            <path d="M8.67 3.17A6 6 0 0 1 18 8c0 2.35.39 3.86.93 4.94" />
            <path d="m2 2 20 20" />
        </Icon>
    );
}

// As Zulip's follow icon: a dot inside two arcs.
export function FollowIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-follow">
            <circle cx="12" cy="12" r="2" />
            <path d="M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 19.07a10 10 0 0 1 0-14.14" />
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

export function LogOutIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-log-out">
            <path d="m16 17 5-5-5-5M21 12H9M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        </Icon>
    );
}

export function EyeOffIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-stop-circle">
            <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49M14.084 14.158a3 3 0 0 1-4.242-4.242M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143M2 2l20 20" />
        </Icon>
    );
}

export function EyeIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-play-circle">
            <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
            <circle cx="12" cy="12" r="3" />
        </Icon>
    );
}

export function HelpIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-help">
            <circle cx="12" cy="12" r="10" />
            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01" />
        </Icon>
    );
}

export function GearIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-gear">
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <circle cx="12" cy="12" r="3" />
        </Icon>
    );
}

export function MonitorIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-monitor">
            <rect width="20" height="14" x="2" y="3" rx="2" />
            <path d="M8 21h8M12 17v4" />
        </Icon>
    );
}

export function GitPullRequestIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-git-pull-request">
            <circle cx="18" cy="18" r="3" />
            <circle cx="6" cy="6" r="3" />
            <path d="M13 6h3a2 2 0 0 1 2 2v7M6 9v12" />
        </Icon>
    );
}

export function FileTextIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-file-text">
            <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
            <path d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8" />
        </Icon>
    );
}

export function SmilePlusIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-smile-bigger">
            <path d="M22 11v1a10 10 0 1 1-9-10M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01M16 5h6M19 2v6" />
        </Icon>
    );
}

export function MoreVerticalIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-more-vertical">
            <path d="M12 5h.01M12 12h.01M12 19h.01" stroke-width="2.6" />
        </Icon>
    );
}

export function StarIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-star">
            <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />
        </Icon>
    );
}

export function EditIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-edit">
            <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497zM15 5l4 4" />
        </Icon>
    );
}

export function MoveIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-move-alt">
            <path d="M12 2v20M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M5 9l-3 3 3 3M9 5l3-3 3 3" />
        </Icon>
    );
}

export function TrashIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-trash">
            <path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2M10 11v6M14 11v6" />
        </Icon>
    );
}

export function MarkAsUnreadIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-mark-as-unread">
            <path d="M11.7 3H5a2 2 0 0 0-2 2v16l4-4h12a2 2 0 0 0 2-2v-2.7" />
            <circle cx="18" cy="6" r="3" />
        </Icon>
    );
}

export function SourceIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-source">
            <path d="M10 12.5 8 15l2 2.5M14 12.5l2 2.5-2 2.5M14 2v4a2 2 0 0 0 2 2h4M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
        </Icon>
    );
}
