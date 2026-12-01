// Line icons from Lucide (see THIRDPARTY), the style of the Frosted
// look. They are drawn inline so that they take the text color, and
// hidden from screen readers; the controls that hold them carry
// labels.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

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
