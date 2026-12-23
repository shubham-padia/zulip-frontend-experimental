// Small parts that Inbox and Recent conversations share.

import "./view_parts.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon, MoreVerticalIcon, SearchIcon} from "../icons.tsx";
import {is_popover_open_from, toggle_popover} from "../popovers/popover_state.ts";

// An unread count as a plain number, which marks the conversation
// as read when clicked, as in the web app. A live change pops the
// number, as in the left sidebar.
export function MarkAsReadCount(props: {
    count: number;
    muted?: boolean;
    on_mark_as_read: () => void;
}): JSX.Element {
    let element: HTMLButtonElement | undefined;
    createEffect(
        () => props.count,
        (count, previous) => {
            if (element === undefined || previous === undefined || count === previous) {
                return;
            }
            element.classList.remove("view-unread-count-pop");
            // Reading the layout restarts the animation.
            element.getBoundingClientRect();
            element.classList.add("view-unread-count-pop");
        },
    );
    return (
        <Show when={props.count > 0}>
            <button
                ref={(el) => {
                    element = el;
                }}
                type="button"
                class={["view-unread-count", {"view-unread-count-muted": props.muted === true}]}
                data-nav-col=""
                aria-label={$t(
                    {
                        defaultMessage:
                            "{count, plural, one {# unread message} other {# unread messages}}. Mark as read",
                    },
                    {count: props.count},
                )}
                data-tooltip={$t({defaultMessage: "Mark as read"})}
                onAnimationEnd={(event) => {
                    event.currentTarget.classList.remove("view-unread-count-pop");
                }}
                onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    props.on_mark_as_read();
                }}
            >
                {props.count}
            </button>
        </Show>
    );
}

// The "@" that marks unread mentions.
export function UnreadMentionMarker(props: {show: boolean}): JSX.Element {
    return (
        <Show when={props.show}>
            <span
                class="view-unread-mention"
                data-tooltip={$t({defaultMessage: "You have unread mentions"})}
                aria-label={$t({defaultMessage: "You have unread mentions"})}
                role="img"
            >
                @
            </span>
        </Show>
    );
}

// The vertical ellipsis at the end of a topic's row in Inbox and
// Recent conversations, which opens the topic's menu, as the web
// app's .inbox-topic-menu and .recent_view_focusable topic menu.
export function TopicMenuButton(props: {channel_id: number; topic: string}): JSX.Element {
    let button: HTMLButtonElement | undefined;
    return (
        <button
            ref={(element) => {
                button = element;
            }}
            type="button"
            class="visibility-policy-button view-topic-menu-button"
            data-nav-col=""
            aria-label={$t({defaultMessage: "Topic actions"})}
            data-tooltip={$t({defaultMessage: "Topic actions"})}
            aria-haspopup="menu"
            aria-expanded={is_popover_open_from(button) ? "true" : "false"}
            onClick={(event) => {
                toggle_popover({
                    kind: "topic",
                    channel_id: props.channel_id,
                    topic: props.topic,
                    anchor: event.currentTarget,
                    placement: "bottom-end",
                });
            }}
        >
            <MoreVerticalIcon class="app-icon" />
        </button>
    );
}

export function ViewSearch(props: {
    value: string;
    placeholder: string;
    label: string;
    on_input: (value: string) => void;
}): JSX.Element {
    let input: HTMLInputElement | undefined;
    return (
        <div class="view-search">
            <SearchIcon class="view-search-icon" />
            <input
                ref={(element) => {
                    input = element;
                }}
                type="text"
                class="view-search-input"
                data-nav-tool=""
                value={props.value}
                placeholder={props.placeholder}
                aria-label={props.label}
                autocomplete="off"
                onInput={(event) => {
                    props.on_input(event.currentTarget.value);
                }}
            />
            <Show when={props.value !== ""}>
                <IconButton
                    class="view-search-clear"
                    label={$t({defaultMessage: "Clear filter"})}
                    icon={CloseIcon}
                    size="small"
                    onClick={() => {
                        props.on_input("");
                        input?.focus();
                    }}
                />
            </Show>
        </div>
    );
}
