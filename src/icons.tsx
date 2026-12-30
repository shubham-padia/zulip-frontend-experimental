// Line icons from Lucide, and solid ones for what people look for the
// most: views, channels, people, topics and the main buttons. The solid
// ones are our own drawings, or from Phosphor. See THIRDPARTY. They are
// drawn inline so that they take the text color, and hidden from screen
// readers; the controls that hold them carry labels.

import type {JSX} from "@solidjs/web";
import type {Component} from "solid-js";
import {Match, Switch, createUniqueId} from "solid-js";

import "./icons.css";
import type {ChannelInfo} from "./state/types.ts";

type IconProps = {class: string};

// Any of the icons, for what draws the one it is given.
export type IconComponent = Component<IconProps>;

// Each icon also gets the class Zulip's icon font gives the same
// icon, such as zulip-icon-hashtag, so styles and tests can tell
// them apart.
function Icon(
    props: IconProps & {
        icon_class: string;
        // Points along the line, so a right-to-left page mirrors it.
        directional?: boolean;
        children: JSX.Element;
    },
): JSX.Element {
    return (
        <svg
            class={[
                props.class,
                props.icon_class,
                {"directional-icon": props.directional === true},
            ]}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            {props.children}
        </svg>
    );
}

// A solid icon, which is easier to see than a line icon at the size of
// a row, in the color of the text around it. Its drawing fills about 21
// of the 24 units, centered, so that icons in a column line up and
// weigh the same. A sign on it has the color behind the icon, see
// icons.css.
function SolidIcon(
    props: IconProps & {
        icon_class: string;
        directional?: boolean;
        children: JSX.Element;
    },
): JSX.Element {
    return (
        <svg
            class={[
                props.class,
                props.icon_class,
                "solid-icon",
                {"directional-icon": props.directional === true},
            ]}
            viewBox="0 0 24 24"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            {props.children}
        </svg>
    );
}

// The icon of a channel, whose color is that of the text around it.
function channel_icon_class(class_name: string): string {
    return `${class_name} channel-color-icon`;
}

export function HashtagIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-hashtag">
            <path
                fill="currentcolor"
                d="M9.35 1.52a1.93 1.93 0 0 1 1.69 2.17l-0.36 2.89h3.85l0.49-3.37a1.93 1.93 0 1 1 3.85 0.48l-0.36 2.89h2.05a1.93 1.93 0 1 1 0 3.86H18.03l-0.36 3.13h2.05a1.93 1.93 0 1 1 0 3.86h-2.53l-0.49 3.37a1.93 1.93 0 1 1-3.85-0.48l0.36-2.89H9.35l-0.48 3.37a1.93 1.93 0 1 1-3.86-0.48l0.37-2.89H3.45a1.93 1.93 0 1 1 0-3.86h2.41l0.36-3.13H4.29a1.93 1.93 0 1 1 0-3.86h2.53L7.18 3.21a1.93 1.93 0 0 1 2.17-1.69zM10.2 10.44l-0.37 3.13h3.86l0.36-3.13z"
            />
        </SolidIcon>
    );
}

export function LockIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-lock">
            <path
                fill="none"
                stroke="currentcolor"
                stroke-width="3.18"
                d="M7.29 11.56V7.2a4.71 4.71 0 0 1 9.42 0V11.56"
            />
            <path
                fill="currentcolor"
                d="M6.7 9.44h10.6a3.53 3.53 0 0 1 3.54 3.53v5.89a3.53 3.53 0 0 1-3.54 3.53h-10.6a3.53 3.53 0 0 1-3.53-3.53v-5.89a3.53 3.53 0 0 1 3.53-3.53z"
            />
        </SolidIcon>
    );
}

export function GlobeIcon(props: IconProps): JSX.Element {
    const mask_id = createUniqueId();
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-globe">
            {/* The lines are cut out, so that they have the background's color. */}
            <mask id={mask_id}>
                <path fill="white" d="M0 0h24v24H0z" />
                <path
                    fill="none"
                    stroke="black"
                    stroke-width="2.15"
                    d="M0 12h24M7.21 12a11 4.78 90 1 0 9.57 0 11 4.78 90 1 0-9.57 0z"
                />
            </mask>
            <path
                fill="currentcolor"
                mask={`url(#${mask_id})`}
                d="M1 12a11 11 0 1 0 21.99 0 11 11 0 1 0-21.99 0z"
            />
        </SolidIcon>
    );
}

// The icon of a channel's privacy, as in Zulip: a lock for a private
// channel, a globe for a web-public one, and a hashtag otherwise.
// As Zulip's stream_privacy: archived channels show an archive box,
// whatever their privacy.
export function ChannelIcon(
    props: IconProps & {
        // Undefined for a channel that the user cannot see.
        channel:
            | (Pick<ChannelInfo, "invite_only" | "is_web_public"> & {
                  is_archived?: boolean | undefined;
              })
            | undefined;
    },
): JSX.Element {
    return (
        <Switch fallback={<navigation_icons.channel class={props.class} />}>
            <Match when={props.channel?.is_archived === true}>
                <navigation_icons.archived_channel class={props.class} />
            </Match>
            <Match when={props.channel?.invite_only}>
                <navigation_icons.private_channel class={props.class} />
            </Match>
            <Match when={props.channel?.is_web_public}>
                <navigation_icons.web_public_channel class={props.class} />
            </Match>
        </Switch>
    );
}

export function AllMessagesIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-all-messages" directional>
            <path
                fill="currentcolor"
                d="M4.05 2.51h15.91a2.39 2.39 0 0 1 0 4.89H4.05a2.39 2.39 0 0 1 0-4.89zM4.05 9.56h15.91a2.39 2.39 0 0 1 0 4.89H4.05a2.39 2.39 0 0 1 0-4.89zM4.05 16.61h9.09a2.39 2.39 0 0 1 0 4.89H4.05a2.39 2.39 0 0 1 0-4.89z"
            />
        </SolidIcon>
    );
}

export function InboxIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-inbox">
            <path
                fill="currentcolor"
                fill-rule="evenodd"
                d="M6.56 2.21h10.89c1.38 0 2.54 0.81 3.01 2.08l2.31 6.48c0.12 0.35 0.23 0.82 0.23 1.16v5.79a3.47 3.47 0 0 1-3.47 3.47h-15.05a3.47 3.47 0 0 1-3.48-3.47v-5.79c0-0.34 0.12-0.81 0.24-1.16l2.31-6.48c0.47-1.27 1.62-2.08 3.01-2.08zM7.03 5.57L5.06 11.12h2.66c0.69 0 1.27 0.35 1.5 1.04 0.47 1.28 1.51 1.97 2.78 1.97s2.32-0.69 2.78-1.97c0.23-0.69 0.81-1.04 1.51-1.04H18.95l-1.97-5.55z"
            />
        </SolidIcon>
    );
}

export function RecentIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-recent">
            <path fill="currentcolor" d="M1 12a11 11 0 1 0 21.99 0 11 11 0 1 0-21.99 0z" />
            <path fill="none" stroke="white" stroke-width="2.87" d="M12 6.03v6.21l3.94 2.39" />
        </SolidIcon>
    );
}

export function AtSignIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-at-sign">
            <circle cx="12" cy="12" r="4" />
            <path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" />
        </Icon>
    );
}

export function StarIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-star">
            <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" />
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

export function ArrowRightIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-arrow-right" directional>
            <path d="M5 12h14" />
            <path d="m12 5 7 7-7 7" />
        </Icon>
    );
}

export function ArrowLeftIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-arrow-left" directional>
            <path d="m12 19-7-7 7-7" />
            <path d="M19 12H5" />
        </Icon>
    );
}

export function ChevronLeftIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-chevron-left" directional>
            <path d="m15 18-6-6 6-6" />
        </Icon>
    );
}

export function ChevronRightIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-chevron-right" directional>
            <path d="m9 18 6-6-6-6" />
        </Icon>
    );
}

export function PanelLeftIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-panel-left" directional>
            <path
                fill="none"
                stroke="currentcolor"
                stroke-width="2.8"
                d="M7.09 4.07h9.81a4.2 4.2 0 0 1 4.2 4.2v7.47a4.2 4.2 0 0 1-4.2 4.2h-9.81a4.2 4.2 0 0 1-4.2-4.2v-7.47a4.2 4.2 0 0 1 4.2-4.2z"
            />
            <path fill="currentcolor" d="M3.83 4.77h6.53v14.47H3.83z" />
        </SolidIcon>
    );
}

export function SendIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-send" directional>
            <path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" />
            <path d="m21.854 2.147-10.94 10.939" />
        </Icon>
    );
}

export function SearchIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-search">
            <path
                fill="none"
                stroke="currentcolor"
                stroke-width="3.5"
                d="M3.24 10.9a7.66 7.66 0 1 0 15.32 0 7.66 7.66 0 1 0-15.32 0zM20.75 20.75l-3.94-3.94"
            />
        </SolidIcon>
    );
}

export function UserIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-user">
            <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
        </Icon>
    );
}

const users_shape =
    "M15.41 18.32a0.75 0.75 0 0 1-0.63 1.16H0.99a0.75 0.75 0 0 1-0.62-1.16 8.96 8.96 0 0 1 4.41-3.52 5.61 5.61 0 1 1 6.22 0A8.96 8.96 0 0 1 15.41 18.32Zm8.21-0.01a8.96 8.96 0 0 0-4.4-3.51A5.61 5.61 0 0 0 13.56 5.14a0.37 0.37 0 0 0-0.12 0.56A7.09 7.09 0 0 1 13.78 14.11a0.37 0.37 0 0 0 0.1 0.51 10.5 10.5 0 0 1 2.79 2.88 2.24 2.24 0 0 1 0.34 1.54 0.37 0.37 0 0 0 0.37 0.44h5.63a0.75 0.75 0 0 0 0.72-0.56A0.77 0.77 0 0 0 23.62 18.31Z";

export function UsersIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-user-list">
            <path fill="currentcolor" d={users_shape} />
        </SolidIcon>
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

export function MinusIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-minus">
            <path d="M5 12h14" />
        </Icon>
    );
}

export function SquarePlusIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-square-plus">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path d="M8 12h8M12 8v8" />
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
        <SolidIcon class={props.class} icon_class="zulip-icon-link">
            <path
                fill="none"
                stroke="currentcolor"
                stroke-width="2.82"
                d="M10.12 12.94a4.7 4.7 0 0 0 7.08 0.5l2.82-2.81a4.7 4.7 0 0 0-6.64-6.64l-1.62 1.6M13.88 11.06a4.7 4.7 0 0 0-7.08-0.51l-2.82 2.82a4.7 4.7 0 0 0 6.64 6.64l1.6-1.61"
            />
        </SolidIcon>
    );
}

// Buttons on headers, messages, rows and in the compose box are line
// icons of one weight. This one is for changing something, and the
// solid EditIcon for writing.
export function EditLineIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-edit">
            <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
            <path d="m15 5 4 4" />
        </Icon>
    );
}

export function CheckLineIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-check">
            <path d="M20 6 9 17l-5-5" />
        </Icon>
    );
}

export function BellLineIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-inherit">
            <path d="M10.268 21a2 2 0 0 0 3.464 0" />
            <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
        </Icon>
    );
}

// Filled, to tell a followed topic from one with the default policy.
export function FollowLineIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-follow">
            <path d="M10.268 21a2 2 0 0 0 3.464 0" />
            <path
                fill="currentColor"
                d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"
            />
        </Icon>
    );
}

export function BellRingLineIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-unmute">
            <path d="M10.268 21a2 2 0 0 0 3.464 0" />
            <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
            <path d="M22 8c0-2.3-.8-4.3-2-6" />
            <path d="M4 2C2.8 3.7 2 5.7 2 8" />
        </Icon>
    );
}

export function BellOffLineIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-mute">
            <path d="M10.268 21a2 2 0 0 0 3.464 0" />
            <path d="M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742" />
            <path d="M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05" />
            <path d="m2 2 20 20" />
        </Icon>
    );
}

export function LinkLineIcon(props: IconProps): JSX.Element {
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

// The quotation marks of the message actions; QuoteIcon is the
// formatting of a text.
export function QuoteMessageIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-quote-message">
            <path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z" />
            <path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z" />
        </Icon>
    );
}

export function ForwardIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-forward-message" directional>
            <path d="m15 17 5-5-5-5M4 18v-2a4 4 0 0 1 4-4h12" />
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
            <circle cx="12" cy="12" r="9" />
            <path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" />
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

export function VideoCallIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-video-call">
            <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
            <rect x="2" y="6" width="14" height="12" rx="2" />
        </Icon>
    );
}

export function VoiceCallIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-voice-call">
            <path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384" />
        </Icon>
    );
}

// The Frosted prototype's poll drawing.
export function PollIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-poll">
            <path d="M5 20V11M12 20V4M19 20v-6" />
        </Icon>
    );
}

export function TodoListIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-todo-list">
            <rect x="3" y="5" width="6" height="6" rx="1" />
            <path d="m3 17 2 2 4-4M13 6h8M13 12h8M13 18h8" />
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

export function RotateIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-rotate-cw">
            <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5" />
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
        <SolidIcon class={props.class} icon_class="zulip-icon-user-group">
            <path fill="currentcolor" d={users_shape} />
        </SolidIcon>
    );
}

export function RoleIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-role">
            <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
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
        <Icon class={props.class} icon_class="zulip-icon-corner-down-right" directional>
            <path d="m15 10 5 5-5 5" />
            <path d="M4 4v7a4 4 0 0 0 4 4h12" />
        </Icon>
    );
}

export function CheckIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-check">
            <path
                fill="none"
                stroke="currentcolor"
                stroke-width="4.03"
                d="M20.48 6.17L8.82 17.83l-5.31-5.3"
            />
        </SolidIcon>
    );
}

export function UserPlusIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-user-plus">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M19 8v6" />
            <path d="M22 11h-6" />
        </Icon>
    );
}

// The topic visibility policies' icons: the channel's default,
// unmuted, muted and followed.
export function BellIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-inherit">
            <path
                fill="currentcolor"
                d="M16.13 21.92a0.83 0.83 0 0 1-0.82 0.83H8.69a0.83 0.83 0 1 1 0-1.65h6.62A0.83 0.83 0 0 1 16.13 21.92Zm5.57-4.96C21.12 15.97 20.27 13.17 20.27 9.52a8.27 8.27 0 1 0-16.54 0c0 3.65-0.85 6.45-1.43 7.44A1.65 1.65 0 0 0 3.73 19.44H20.27a1.65 1.65 0 0 0 1.43-2.48Z"
            />
        </SolidIcon>
    );
}

export function BellRingIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-unmute">
            <path
                fill="currentcolor"
                d="M15.47 20.93a0.7 0.7 0 0 1-0.69 0.7H9.22a0.7 0.7 0 1 1 0-1.39h5.56A0.7 0.7 0 0 1 15.47 20.93Zm4.68-4.16C19.66 15.93 18.95 13.58 18.95 10.52a6.95 6.95 0 1 0-13.9 0c0 3.06-0.71 5.41-1.2 6.25A1.39 1.39 0 0 0 5.05 18.85H18.95a1.39 1.39 0 0 0 1.2-2.08Z"
            />
            <path
                fill="none"
                stroke="currentcolor"
                stroke-width="2.6"
                d="M4.4 2.2A9.6 9.6 0 0 0 1.6 7.6M19.6 2.2a9.6 9.6 0 0 1 2.8 5.4"
            />
        </SolidIcon>
    );
}

export function BellOffIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-mute">
            <path
                fill="currentcolor"
                d="M21.7 18.62v0a0.19 0.19 0 0 1-0.31 0.02L7.38 3.23a0.41 0.41 0 0 1 0.08-0.62A8.22 8.22 0 0 1 12.12 1.25C16.65 1.32 20.25 5.08 20.27 9.61c0.01 3.61 0.86 6.37 1.43 7.34A1.64 1.64 0 0 1 21.7 18.62ZM15.31 21.1H8.72A0.85 0.85 0 0 0 7.87 21.87 0.83 0.83 0 0 0 8.69 22.75h6.59a0.85 0.85 0 0 0 0.85-0.77A0.83 0.83 0 0 0 15.31 21.1ZM4.33 2.35A0.83 0.83 0 1 0 3.11 3.46L4.85 5.37A8.21 8.21 0 0 0 3.72 9.52c0 3.63-0.84 6.41-1.41 7.41a1.7 1.7 0 0 0 0.01 1.73A1.63 1.63 0 0 0 3.72 19.44H17.65l2.01 2.21a0.83 0.83 0 0 0 1.22-1.11Z"
            />
        </SolidIcon>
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
                    <path d="M5 9h15M4 15h15M10.5 3.5 8 20.5M16 3.5l-2.5 17" />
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

export function SendDirectMessageIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-send-dm">
            <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
        </Icon>
    );
}

export function ClockIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-clock">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 6v6l4 2" />
        </Icon>
    );
}

export function MailIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-mail">
            <rect width="20" height="16" x="2" y="4" rx="2" />
            <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        </Icon>
    );
}

export function MessageSquareIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-message-square">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </Icon>
    );
}

export function GifIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-gif">
            <rect x="2.5" y="5" width="19" height="14" rx="3" />
            <path d="M10 9.5H8.25a1.25 1.25 0 0 0-1.25 1.25v2.5c0 .69.56 1.25 1.25 1.25H10v-2.25H8.75M12.5 9.5v5M15.5 14.5v-5h2.5M15.5 12h2" />
        </Icon>
    );
}

export function MessageSquareTextIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-message-square-text">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM13 8H7M17 12H7" />
        </Icon>
    );
}

export function MarkAsReadIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-mark-as-read">
            <path d="M18 6 7 17l-5-5M22 10l-7.5 7.5L13 16" />
        </Icon>
    );
}

export function FollowIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-follow">
            <path
                fill="currentcolor"
                d="M16.13 21.92a0.83 0.83 0 0 1-0.82 0.83H8.69a0.83 0.83 0 1 1 0-1.65h6.62A0.83 0.83 0 0 1 16.13 21.92Zm5.57-4.96C21.12 15.97 20.27 13.17 20.27 9.52a8.27 8.27 0 1 0-16.54 0c0 3.65-0.85 6.45-1.43 7.44A1.65 1.65 0 0 0 3.73 19.44H20.27a1.65 1.65 0 0 0 1.43-2.48Z"
            />
        </SolidIcon>
    );
}

export function PinIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-pin">
            <path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
        </Icon>
    );
}

export function UnpinIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-unpin">
            <path d="M12 17v5M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89M2 2l20 20M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11" />
        </Icon>
    );
}

export function PaletteIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-pipette">
            <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
            <circle cx="13.5" cy="6.5" r="1" />
            <circle cx="17.5" cy="10.5" r="1" />
            <circle cx="8.5" cy="7.5" r="1" />
            <circle cx="6.5" cy="12.5" r="1" />
        </Icon>
    );
}

export function MoreVerticalIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-more-vertical">
            <path
                fill="currentcolor"
                d="M12 1.99h0a2.67 2.67 0 0 1 2.67 2.67v0a2.67 2.67 0 0 1-2.67 2.67h0a2.67 2.67 0 0 1-2.66-2.67v0a2.67 2.67 0 0 1 2.66-2.67zM12 9.33h0a2.67 2.67 0 0 1 2.67 2.67v0a2.67 2.67 0 0 1-2.67 2.66h0a2.67 2.67 0 0 1-2.66-2.66v0a2.67 2.67 0 0 1 2.66-2.67zM12 16.66h0a2.67 2.67 0 0 1 2.67 2.67v0a2.67 2.67 0 0 1-2.67 2.67h0a2.67 2.67 0 0 1-2.66-2.67v0a2.67 2.67 0 0 1 2.66-2.67z"
            />
        </SolidIcon>
    );
}

export function MoreHorizontalIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-more-horizontal">
            <circle fill="currentcolor" cx="5" cy="12" r="2" />
            <circle fill="currentcolor" cx="12" cy="12" r="2" />
            <circle fill="currentcolor" cx="19" cy="12" r="2" />
        </SolidIcon>
    );
}

export function LogInIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-log-in">
            <path d="m10 17 5-5-5-5M15 12H3M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
        </Icon>
    );
}

export function LogOutIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-log-out" directional>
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

export function FolderIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-folder">
            <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
        </Icon>
    );
}

// A folder with a chevron, for a menu of folders.
export function FolderChevronIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-folder-chevron">
            <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
            <path d="m9 11.5 3 3 3-3" />
        </Icon>
    );
}

export function FolderSearchIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-folder-search">
            <path d="M10.7 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v4.1" />
            <circle cx="17" cy="17" r="3" />
            <path d="m21 21-1.9-1.9" />
        </Icon>
    );
}

export function HelpIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-help">
            <path
                fill="currentcolor"
                d="M12 1A11 11 0 1 0 23 12 11.01 11.01 0 0 0 12 1Zm0 17.77a1.27 1.27 0 1 1 1.27-1.27A1.27 1.27 0 0 1 12 18.77Zm0.85-5.15V13.69a0.85 0.85 0 0 1-1.7 0v-0.84a0.85 0.85 0 0 1 0.85-0.85c1.4 0 2.54-0.95 2.54-2.12s-1.14-2.11-2.54-2.11-2.54 0.95-2.54 2.11v0.43a0.85 0.85 0 0 1-1.69 0v-0.43c0-2.09 1.9-3.8 4.23-3.8s4.23 1.71 4.23 3.8C16.23 11.72 14.78 13.26 12.85 13.62Z"
            />
        </SolidIcon>
    );
}

// The compose box's help on formatting, among other line icons.
export function FormattingIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-type-big">
            <path d="m3 18 4.5-12L12 18M4.5 14h6M20.5 11v7" />
            <circle cx="17" cy="14.5" r="3.5" />
        </Icon>
    );
}

export function FormattingHelpIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-help">
            <circle cx="12" cy="12" r="10" />
            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01" />
        </Icon>
    );
}

export function InfoIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-info">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4M12 8h.01" />
        </Icon>
    );
}

export function KeyboardIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-keyboard">
            <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
            <path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8" />
        </Icon>
    );
}

export function GearIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-gear">
            <path
                fill="currentcolor"
                d="M23.04 9.91a0.8 0.8 0 0 0-0.39-0.54l-2.99-1.71-0.02-3.38a0.8 0.8 0 0 0-0.28-0.61 11.24 11.24 0 0 0-3.69-2.07 0.8 0.8 0 0 0-0.65 0.06L12 3.35 8.97 1.65a0.8 0.8 0 0 0-0.65-0.06A11.24 11.24 0 0 0 4.64 3.68a0.8 0.8 0 0 0-0.28 0.61l-0.02 3.38-3 1.71a0.8 0.8 0 0 0-0.39 0.54 10.69 10.69 0 0 0 0 4.17 0.8 0.8 0 0 0 0.39 0.54l3 1.71 0.01 3.38a0.8 0.8 0 0 0 0.29 0.61 11.24 11.24 0 0 0 3.69 2.08 0.8 0.8 0 0 0 0.64-0.06L12 20.65 15.03 22.35a0.79 0.79 0 0 0 0.39 0.1 0.81 0.81 0 0 0 0.26-0.05 11.26 11.26 0 0 0 3.68-2.08 0.8 0.8 0 0 0 0.28-0.61l0.02-3.38 3-1.71a0.8 0.8 0 0 0 0.39-0.54A10.69 10.69 0 0 0 23.04 9.91ZM12 16.02a4.02 4.02 0 1 1 4.02-4.02A4.02 4.02 0 0 1 12 16.02Z"
            />
        </SolidIcon>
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

export function VolumeIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-volume">
            <path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
            <path d="M16 9a5 5 0 0 1 0 6M19.364 18.364a9 9 0 0 0 0-12.728" />
        </Icon>
    );
}

export function SortIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-sort">
            <path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16" />
        </Icon>
    );
}

export function SmartphoneIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-smartphone">
            <rect width="14" height="20" x="5" y="2" rx="2" />
            <path d="M12 18h.01" />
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

export function FileCheckIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-file-check">
            <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
            <path d="M14 2v4a2 2 0 0 0 2 2h4M9 15l2 2 4-4" />
        </Icon>
    );
}

export function FileIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-file">
            <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
            <path d="M14 2v4a2 2 0 0 0 2 2h4" />
        </Icon>
    );
}

export function FileSpreadsheetIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-file-spreadsheet">
            <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
            <path d="M14 2v4a2 2 0 0 0 2 2h4M8 13h2M14 13h2M8 17h2M14 17h2" />
        </Icon>
    );
}

export function FileArchiveIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-file-archive">
            <path d="M15.5 22H18a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v16a2 2 0 0 0 .274 1.01" />
            <path d="M14 2v4a2 2 0 0 0 2 2h4M10 7V6M10 12v-1M10 18v-2" />
            <circle cx="10" cy="20" r="2" />
        </Icon>
    );
}

export function FilmIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-film">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path d="M7 3v18M17 3v18M3 7.5h4M3 12h18M3 16.5h4M17 7.5h4M17 16.5h4" />
        </Icon>
    );
}

export function MusicIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-music">
            <path d="M9 18V5l12-2v13" />
            <circle cx="6" cy="18" r="3" />
            <circle cx="18" cy="16" r="3" />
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

export function EditIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-edit">
            <path
                fill="currentcolor"
                d="M15.2 2.75a3.5 3.5 0 0 1 4.89 0l1.17 1.17a3.5 3.5 0 0 1 0 4.89l-1.75 1.75-6.06-6.06zM12.17 5.78l6.06 6.06-8.28 8.28c-0.35 0.35-0.7 0.58-1.17 0.7l-5.47 1.4c-0.94 0.23-1.75-0.59-1.52-1.52l1.4-5.48c0.12-0.46 0.35-0.81 0.7-1.16z"
            />
        </SolidIcon>
    );
}

export function MoveIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-move-alt">
            <path d="M12 2v20M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M5 9l-3 3 3 3M9 5l3-3 3 3" />
        </Icon>
    );
}

export function FlagIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-flag">
            <path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528" />
        </Icon>
    );
}

export function MegaphoneOffIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-megaphone-off">
            <path d="M11.636 6A13 13 0 0 0 19.4 3.2 1 1 0 0 1 21 4v11.344" />
            <path d="M14.378 14.357A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h1" />
            <path d="m2 2 20 20M8 8v6" />
            <path d="M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14" />
        </Icon>
    );
}

export function ScaleIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-scale">
            <path d="M12 3v18M7 21h10" />
            <path d="m19 8 3 8a5 5 0 0 1-6 0zV7M5 8l3 8a5 5 0 0 1-6 0zV7" />
            <path d="M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1" />
        </Icon>
    );
}

export function EllipsisIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-ellipsis">
            <circle cx="12" cy="12" r="1" />
            <circle cx="19" cy="12" r="1" />
            <circle cx="5" cy="12" r="1" />
        </Icon>
    );
}

export function CircleCheckIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-check-circle">
            <circle cx="12" cy="12" r="10" />
            <path d="m16 9-5.5 5.5L8 12" />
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

export function ArchiveIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-archive">
            <path
                fill="currentcolor"
                d="M7.67 1.76h8.65a5.92 5.92 0 0 1 5.92 5.92v8.65a5.92 5.92 0 0 1-5.92 5.92h-8.65a5.92 5.92 0 0 1-5.92-5.92v-8.65a5.92 5.92 0 0 1 5.92-5.92z"
            />
            <path
                fill="white"
                d="M17.55 7.37H6.44A0.93 0.93 0 0 0 5.51 8.3V9.69a0.93 0.93 0 0 0 0.93 0.92v5.1a0.93 0.93 0 0 0 0.92 0.93H16.63a0.93 0.93 0 0 0 0.92-0.93V10.61a0.93 0.93 0 0 0 0.93-0.92V8.3A0.93 0.93 0 0 0 17.55 7.37Zm-4.16 5.56H10.61a0.46 0.46 0 0 1 0-0.93h2.78a0.46 0.46 0 0 1 0 0.93Zm4.16-3.24H6.44V8.3H17.55V9.69Z"
            />
        </SolidIcon>
    );
}

export function UnarchiveIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-unarchive">
            <rect x="2" y="3" width="20" height="5" rx="1" />
            <path d="M4 8v11a2 2 0 0 0 2 2h2M20 8v11a2 2 0 0 1-2 2h-2M9 15l3-3 3 3M12 12v9" />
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

// Messages with alert words.
export function MegaphoneIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-megaphone">
            <path d="M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" />
            <path d="M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14M8 6v8" />
        </Icon>
    );
}

export function UnreadIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-unread">
            <circle cx="12" cy="12" r="9" />
            <circle fill="currentcolor" stroke="none" cx="12" cy="12" r="3.5" />
        </Icon>
    );
}

export function UnresolvedIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-unresolved">
            <circle cx="12" cy="12" r="9" stroke-dasharray="4 3.07" />
        </Icon>
    );
}

// Marking a resolved topic as unresolved.
export function CheckXIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-check-x">
            <circle cx="12" cy="12" r="10" />
            <path d="m15 9-6 6M9 9l6 6" />
        </Icon>
    );
}

export function CalendarIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-calendar">
            <path d="M8 2v4M16 2v4M3 10h18" />
            <rect width="18" height="18" x="3" y="4" rx="2" />
        </Icon>
    );
}

export function SunIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-sun">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </Icon>
    );
}

export function SunriseIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-sunrise">
            <path d="M12 2v8m-7.07.93 1.41 1.41M2 18h2m16 0h2m-2.93-7.07-1.41 1.41M22 22H2M8 6l4-4 4 4" />
            <path d="M16 18a4 4 0 0 0-8 0" />
        </Icon>
    );
}

export function CalendarClockIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-calendar-clock">
            <path d="M16 14v2.2l1.6 1M16 2v4M8 2v4M3 10h5" />
            <path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5" />
            <circle cx="16" cy="16" r="6" />
        </Icon>
    );
}

export function LinkOffIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-link-2-off">
            <path d="M9 17H7A5 5 0 0 1 7 7M15 7h2a5 5 0 0 1 4 8M8 12h4M2 2l20 20" />
        </Icon>
    );
}

export function UnplugIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-unplug">
            <path d="m19 5 3-3M2 22l3-3M7.5 13.5 10 11M10.5 16.5 13 14M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4zM12 6l6 6 2.3-2.3a2.4 2.4 0 0 0 0-3.4l-2.6-2.6a2.4 2.4 0 0 0-3.4 0z" />
        </Icon>
    );
}

export function TriangleAlertIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-triangle-alert">
            <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01" />
        </Icon>
    );
}

export function CircleAlertIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-exclamation-circle">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 8v4M12 16h.01" />
        </Icon>
    );
}

export function CopyIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-copy">
            <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
        </Icon>
    );
}

export function ExternalLinkIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-external-link">
            <path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
        </Icon>
    );
}

export function HistoryIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-edit-history">
            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5M12 7v5l4 2" />
        </Icon>
    );
}

export function HouseIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-house">
            <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
            <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        </Icon>
    );
}

export function Link2Icon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-link-2">
            <path d="M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 1 1 0 10h-2M8 12h8" />
        </Icon>
    );
}

export function ArrowUpRightIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-arrow-up-right">
            <path d="M7 7h10v10M7 17 17 7" />
        </Icon>
    );
}

export function ArrowDownLeftIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-arrow-down-left">
            <path d="M17 7 7 17M17 17H7V7" />
        </Icon>
    );
}

export function UserCogIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-user-cog">
            <path d="M10 15H6a4 4 0 0 0-4 4v2" />
            <path d="m14.305 16.53.923-.382" />
            <path d="m15.228 13.852-.923-.383" />
            <path d="m16.852 12.228-.383-.923" />
            <path d="m16.852 17.772-.383.924" />
            <path d="m19.148 12.228.383-.923" />
            <path d="m19.53 18.696-.382-.924" />
            <path d="m20.772 13.852.924-.383" />
            <path d="m20.772 16.148.924.383" />
            <circle cx="18" cy="15" r="3" />
            <circle cx="9" cy="7" r="4" />
        </Icon>
    );
}
export function IdCardIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-id-card">
            <path d="M16 10h2M16 14h2" />
            <path d="M6.17 15a3 3 0 0 1 5.66 0" />
            <circle cx="9" cy="11" r="2" />
            <rect x="2" y="5" width="20" height="14" rx="2" />
        </Icon>
    );
}

export function WrenchIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-tool">
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        </Icon>
    );
}

export function CalendarSearchIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-calendar-search">
            <path d="M16 2v4M21 11.75V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7.25M22 22l-1.875-1.875M3 10h18M8 2v4" />
            <circle cx="18" cy="18" r="3" />
        </Icon>
    );
}

export function ArrowUpToLineIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-arrow-up-to-line">
            <path d="M5 3h14M18 13l-6-6-6 6M12 7v14" />
        </Icon>
    );
}

export function CollapseIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-collapse">
            <path d="m7 20 5-5 5 5M7 4l5 5 5-5" />
        </Icon>
    );
}

export function ExpandIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-expand">
            <path d="m7 15 5 5 5-5M7 9l5-5 5 5" />
        </Icon>
    );
}

export function ExpandDiagonalIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-expand-diagonal">
            <path d="M14 6h4v4M10 18H6v-4M18 6l-4.5 4.5M6 18l4.5-4.5" />
        </Icon>
    );
}

export function MaximizeDiagonalIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-maximize-diagonal">
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
        </Icon>
    );
}

export function CollapseDiagonalIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-collapse-diagonal">
            <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />
        </Icon>
    );
}

export function AlarmClockIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-alarm-clock">
            <path
                fill="none"
                stroke="currentcolor"
                stroke-width="3.47"
                d="M2.74 6.39L6.21 3.15M21.27 6.39l-3.48-3.24"
            />
            <path
                fill="currentcolor"
                d="M2.51 13.1a9.49 9.49 0 1 0 18.99 0 9.49 9.49 0 1 0-18.99 0z"
            />
            <path fill="none" stroke="white" stroke-width="2.66" d="M12 8.36v4.97l3.13 1.97" />
        </SolidIcon>
    );
}

// Lucide's circle-slash, for Zulip's deactivated-circle.
export function DeactivatedIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-deactivated-circle">
            <circle cx="12" cy="12" r="10" />
            <path d="m9 15 6-6" />
        </Icon>
    );
}

export function DownloadIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-download">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
        </Icon>
    );
}

export function UploadIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-upload">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
        </Icon>
    );
}

export function UserXIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-user-x">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="m17 8 5 5M22 8l-5 5" />
        </Icon>
    );
}

export function GripIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-grip-vertical">
            <circle cx="9" cy="5" r="1" />
            <circle cx="9" cy="12" r="1" />
            <circle cx="9" cy="19" r="1" />
            <circle cx="15" cy="5" r="1" />
            <circle cx="15" cy="12" r="1" />
            <circle cx="15" cy="19" r="1" />
        </Icon>
    );
}

export function FolderCogIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-folder-cog">
            <path d="M10.3 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v3.3" />
            <circle cx="18" cy="18" r="3" />
            <path d="m19.7 16.3.8-.8M15.5 20.5l.8-.8M16.3 16.3l-.8-.8M20.5 20.5l-.8-.8M21 18h1M14 18h1M18 15v-1M18 22v-1" />
        </Icon>
    );
}

export function ImageIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-image">
            <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
            <circle cx="9" cy="9" r="2" />
            <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
        </Icon>
    );
}

export function SparklesIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-sparkles">
            <path d="M11.02 2.81a1 1 0 0 1 1.96 0l1.05 5.56a2 2 0 0 0 1.6 1.6l5.56 1.05a1 1 0 0 1 0 1.96l-5.56 1.05a2 2 0 0 0-1.6 1.6l-1.05 5.56a1 1 0 0 1-1.96 0l-1.05-5.56a2 2 0 0 0-1.6-1.6l-5.56-1.05a1 1 0 0 1 0-1.96l5.56-1.05a2 2 0 0 0 1.6-1.6zM20 2v4M22 4h-4" />
            <circle cx="4" cy="20" r="2" />
        </Icon>
    );
}

export function CreditCardIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-credit-card">
            <rect width="20" height="14" x="2" y="5" rx="2" />
            <path d="M2 10h20" />
        </Icon>
    );
}

export function RocketIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-rocket">
            <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
            <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
            <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
        </Icon>
    );
}

export function HeartIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-heart">
            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
        </Icon>
    );
}

export function LifeBuoyIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-life-buoy">
            <circle cx="12" cy="12" r="10" />
            <circle cx="12" cy="12" r="4" />
            <path d="m4.93 4.93 4.24 4.24M14.83 9.17l4.24-4.24M14.83 14.83l4.24 4.24M9.17 14.83l-4.24 4.24" />
        </Icon>
    );
}

export function HandshakeIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-handshake">
            <path d="m11 17 2 2a1 1 0 1 0 3-3" />
            <path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4" />
            <path d="m21 3 1 11h-2M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3M3 4h8" />
        </Icon>
    );
}

// The icons of views that are not also the icon of an action.
export function MentionsIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-at-sign">
            <path fill="currentcolor" d="M1 12a11 11 0 1 0 21.99 0 11 11 0 1 0-21.99 0z" />
            <path
                fill="none"
                stroke="white"
                stroke-width="2.15"
                d="M14.88 9.28v3.76a2 2 0 0 0 4 0V12A6.89 6.89 0 1 0 16 17.61M14.88 12a2.88 2.88 0 1 1-5.77 0 2.88 2.88 0 0 1 5.77 0z"
            />
        </SolidIcon>
    );
}

export function ReactionsIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-smile-bigger">
            <path fill="currentcolor" d="M1 12a11 11 0 1 0 21.99 0 11 11 0 1 0-21.99 0z" />
            <path
                class="icon-smile-features"
                d="M8.29 6.86a1.79 1.79 0 0 1 1.79 1.8v1.07a1.79 1.79 0 0 1-3.58 0v-1.07a1.79 1.79 0 0 1 1.79-1.8zM15.7 6.86a1.79 1.79 0 0 1 1.79 1.8v1.07a1.79 1.79 0 0 1-3.58 0v-1.07a1.79 1.79 0 0 1 1.79-1.8zM5.9 13.56h12.19a6.1 6.1 0 0 1-12.19 0z"
            />
        </SolidIcon>
    );
}

export function StarredIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-star">
            <path
                fill="currentcolor"
                d="M22.93 10.46l-4.63 3.99L19.71 20.42a1.68 1.68 0 0 1-2.51 1.83L12.01 19.05 6.82 22.25A1.68 1.68 0 0 1 4.3 20.42l1.42-5.97-4.63-3.99A1.69 1.69 0 0 1 2.05 7.5l6.06-0.49 2.34-5.66a1.68 1.68 0 0 1 3.11 0l2.34 5.66 6.06 0.49a1.69 1.69 0 0 1 0.96 2.96Z"
            />
        </SolidIcon>
    );
}

export function ScheduledIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-calendar-days">
            <path
                fill="currentcolor"
                d="M7.67 1.76h8.65a5.92 5.92 0 0 1 5.92 5.92v8.65a5.92 5.92 0 0 1-5.92 5.92h-8.65a5.92 5.92 0 0 1-5.92-5.92v-8.65a5.92 5.92 0 0 1 5.92-5.92z"
            />
            <path
                fill="white"
                d="M17.98 7.16s0 0 0 0.01l-3.37 11.11a0.92 0.92 0 0 1-0.81 0.67q-0.04 0-0.08 0a0.92 0.92 0 0 1-0.83-0.53L10.78 14.1a0.23 0.23 0 0 1 0.04-0.27l3.36-3.35a0.46 0.46 0 0 0-0.66-0.66L10.17 13.18a0.23 0.23 0 0 1-0.27 0.04L5.57 11.11a0.93 0.93 0 0 1 0.15-1.72l11.11-3.37 0.01 0A0.93 0.93 0 0 1 17.98 7.16Z"
            />
        </SolidIcon>
    );
}

// The mark of a resolved topic, before its name.
export function ResolvedTopicIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-check">
            <path fill="currentcolor" d="M1 12a11 11 0 1 0 21.99 0 11 11 0 1 0-21.99 0z" />
            <path
                fill="none"
                stroke="white"
                stroke-width="3.71"
                d="M6.74 12.48l3.7 3.71 6.81-7.41"
            />
        </SolidIcon>
    );
}

export function PersonIcon(props: IconProps): JSX.Element {
    return (
        <SolidIcon class={props.class} icon_class="zulip-icon-user">
            <path
                fill="currentcolor"
                d="M6.42 6.44a5.58 5.58 0 1 0 11.16 0 5.58 5.58 0 1 0-11.16 0z"
            />
            <path
                fill="currentcolor"
                d="M12 13.44c6.29 0 10.33 2.73 10.33 6.29 0 1.66-1.19 2.61-2.85 2.61H4.53c-1.67 0-2.85-0.95-2.85-2.61 0-3.56 4.03-6.29 10.32-6.29z"
            />
        </SolidIcon>
    );
}

// The icons of the views and conversations, by what they stand for.
// The sidebar, the titles, the headers above messages and the lists all
// take them from here, so that they match.
export const navigation_icons = {
    // Views.
    inbox: InboxIcon,
    recent: RecentIcon,
    combined_feed: AllMessagesIcon,
    mentions: MentionsIcon,
    my_reactions: ReactionsIcon,
    starred: StarredIcon,
    drafts: EditIcon,
    scheduled: ScheduledIcon,
    reminders: AlarmClockIcon,
    // Channels, also ones that are not known, in the color of the text
    // around them. An archived one is gray.
    channel: (props) => <HashtagIcon class={channel_icon_class(props.class)} />,
    private_channel: (props) => <LockIcon class={channel_icon_class(props.class)} />,
    web_public_channel: (props) => <GlobeIcon class={channel_icon_class(props.class)} />,
    archived_channel: (props) => <ArchiveIcon class={`${props.class} quiet-icon`} />,
    followed_topic: FollowIcon,
    muted_topic: BellOffIcon,
    // Direct messages in general. A conversation has the icon of the
    // people in it, see conversation_icon.tsx.
    direct_message: UsersIcon,
} satisfies Record<string, (props: IconProps) => JSX.Element>;

function UnreadMentionsIcon(props: IconProps): JSX.Element {
    return <MentionsIcon class={`${props.class} unread-mentions-icon`} />;
}

// The icon of the Mentions view, red while there are unread mentions.
export function mentions_icon(unread_mention_count: number): IconComponent {
    return unread_mention_count > 0 ? UnreadMentionsIcon : MentionsIcon;
}

export function ZoomInIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-zoom-in">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35M11 8v6M8 11h6" />
        </Icon>
    );
}

export function ZoomOutIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-zoom-out">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35M8 11h6" />
        </Icon>
    );
}

export function ZoomResetIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-zoom-reset">
            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
        </Icon>
    );
}

export function ReplyIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-reply" directional>
            <path d="M20 18v-2a4 4 0 0 0-4-4H4M9 17l-5-5 5-5" />
        </Icon>
    );
}

export function ImageOffIcon(props: IconProps): JSX.Element {
    return (
        <Icon class={props.class} icon_class="zulip-icon-image-off">
            <path d="m2 2 20 20M10.41 10.41a2 2 0 1 1-2.83-2.83M13.5 13.5 6 21M18 12l3 3" />
            <path d="M3.59 3.59A2 2 0 0 0 3 5v14a2 2 0 0 0 2 2h14a2 2 0 0 0 1.41-.59M21 15V5a2 2 0 0 0-2-2H9" />
        </Icon>
    );
}
