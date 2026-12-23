// The controls on a message, as Zulip's message_controls.hbs: for
// the user's own messages, edit, or move where only that is allowed;
// for others' messages, add a reaction; then the message actions
// menu and the star. In the Frosted look, they float in a pill at
// the top right of the message, which shows on hover, on focus and
// on the selected message. Each control has a Frosted tooltip with
// its keyboard shortcut, as the web app's tooltip_templates.hbs.

import "./message_actions.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal} from "solid-js";

import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {EditLineIcon, MoreVerticalIcon, MoveIcon, SmilePlusIcon, StarIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {
    can_move_message,
    is_content_editable,
    is_in_archived_channel,
    seconds_to_next_limit,
} from "../state/message_permissions.ts";
import type {Message} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";

// What the first control of the pill does, as Zulip's: the user's
// own messages offer editing instead of a reaction. Messages in
// archived channels offer neither.
export function first_control(
    message: Message,
    state: Parameters<typeof is_content_editable>[0],
): "edit" | "move" | "react" | undefined {
    if (is_in_archived_channel(state, message)) {
        return undefined;
    }
    if (message.sender_id !== state.current_user_id) {
        return "react";
    }
    if (is_content_editable(state, message)) {
        return "edit";
    }
    return can_move_message(state, message) ? "move" : undefined;
}

// Timers stand still while the computer sleeps, so a long wait is
// checked on the way.
const LONGEST_WAIT_MS = 60_000;

// What the first control does, also once a time limit has passed, as
// Zulip's change_edit_content_button.
function create_first_control(message: () => Message): () => ReturnType<typeof first_control> {
    const {state} = use_app();
    const [checked, set_checked] = createSignal({}, {equals: false});
    const first = createMemo(() => {
        checked();
        return first_control(message(), state);
    });
    createEffect(
        () => {
            checked();
            const seconds =
                first() === "edit" || first() === "move"
                    ? seconds_to_next_limit(state, message())
                    : undefined;
            return seconds === undefined
                ? undefined
                : {wait_ms: Math.min(Math.ceil(seconds * 1000), LONGEST_WAIT_MS)};
        },
        (next) => {
            if (next === undefined) {
                return undefined;
            }
            const timer = setTimeout(() => {
                set_checked({});
            }, next.wait_ms);
            return () => {
                clearTimeout(timer);
            };
        },
    );
    return first;
}

// Whether the feed is too narrow for the first control, which its
// style sheet hides then.
export function hides_first_control(): boolean {
    return (
        typeof window.matchMedia === "function" &&
        window.matchMedia("(width < 576px) or ((width >= 768px) and (width < 849px))").matches
    );
}

// One control. Its label for screen readers names the key too; its
// tooltip shows the keys apart.
function MessageControl(props: {
    kind: "react" | "edit" | "move" | "menu";
    label: string;
    tooltip: string;
    // For the tooltip, separated by spaces.
    hotkey: string;
    icon: IconComponent;
    // What it opens, and whether that is open.
    popup?: "menu" | "dialog";
    is_open?: boolean;
    on_click: (button: HTMLElement) => void;
}): JSX.Element {
    return (
        <button
            type="button"
            class={["message-control", `message-control-${props.kind}`]}
            aria-label={props.label}
            aria-haspopup={props.popup}
            aria-expanded={props.is_open === undefined ? undefined : `${props.is_open}`}
            data-tooltip={props.tooltip}
            data-tooltip-hotkey={props.hotkey}
            data-tooltip-placement="top"
            onClick={(event) => {
                props.on_click(event.currentTarget);
            }}
        >
            {props.icon({class: "message-control-icon"})}
        </button>
    );
}

export function MessageControls(props: {
    message: Message;
    message_actions: MessageActions;
}): JSX.Element {
    const first = create_first_control(() => props.message);
    const starred = (): boolean => props.message.is_starred;

    // The star pops when the message becomes starred while shown.
    const [popping, set_popping] = createSignal(false);
    createEffect(starred, (is_starred, was_starred) => {
        if (is_starred && was_starred === false) {
            set_popping(true);
        }
    });

    const menu_open = (): boolean => props.message_actions.menu()?.message_id === props.message.id;
    const picker_open = (): boolean =>
        props.message_actions.reaction_picker()?.message_id === props.message.id;
    return (
        <div
            class="message-controls"
            role="group"
            aria-label={$t({defaultMessage: "Message actions"})}
        >
            <Show when={first() === "react"}>
                <MessageControl
                    kind="react"
                    label={$t({defaultMessage: "Add emoji reaction (:)"})}
                    tooltip={$t({defaultMessage: "Add emoji reaction"})}
                    hotkey=":"
                    icon={SmilePlusIcon}
                    popup="dialog"
                    is_open={picker_open()}
                    on_click={(button) => {
                        props.message_actions.toggle_reaction_picker(props.message.id, button);
                    }}
                />
            </Show>
            <Show when={first() === "edit"}>
                <MessageControl
                    kind="edit"
                    label={$t({defaultMessage: "Edit message (e)"})}
                    tooltip={$t({defaultMessage: "Edit message"})}
                    hotkey="E"
                    icon={EditLineIcon}
                    on_click={() => {
                        props.message_actions.set_opened_from("control");
                        props.message_actions.start_edit(props.message.id);
                    }}
                />
            </Show>
            <Show when={first() === "move"}>
                <MessageControl
                    kind="move"
                    label={$t({defaultMessage: "Move message (m)"})}
                    tooltip={$t({defaultMessage: "Move message"})}
                    hotkey="M"
                    icon={MoveIcon}
                    on_click={() => {
                        props.message_actions.start_move(props.message.id);
                    }}
                />
            </Show>
            <MessageControl
                kind="menu"
                label={$t({defaultMessage: "Message actions"})}
                tooltip={$t({defaultMessage: "Message actions"})}
                hotkey="I"
                icon={MoreVerticalIcon}
                popup="menu"
                is_open={menu_open()}
                on_click={(button) => {
                    props.message_actions.toggle_menu(props.message.id, button);
                }}
            />
            <button
                type="button"
                class={[
                    "message-control message-control-star",
                    {"message-control-starred": starred()},
                ]}
                aria-label={
                    starred()
                        ? $t({defaultMessage: "Unstar message"})
                        : $t({defaultMessage: "Star message"})
                }
                data-tooltip={
                    starred()
                        ? $t({defaultMessage: "Unstar this message"})
                        : $t({defaultMessage: "Star this message"})
                }
                data-tooltip-hotkey="Ctrl S"
                data-tooltip-placement="top"
                aria-pressed={starred() ? "true" : "false"}
                onAnimationEnd={() => {
                    set_popping(false);
                }}
                onClick={() => {
                    props.message_actions.toggle_starred(props.message.id);
                }}
            >
                <StarIcon
                    class={
                        popping()
                            ? "message-control-icon message-control-star-pop"
                            : "message-control-icon"
                    }
                />
            </button>
        </div>
    );
}
