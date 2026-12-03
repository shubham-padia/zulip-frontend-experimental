// The controls on a message, as Zulip's message_controls.hbs: for
// the user's own messages, edit, or move where only that is allowed;
// for others' messages, add a reaction; then the message actions
// menu and the star. In the Frosted look, they float in a pill at
// the top right of the message, which shows on hover, on focus and
// on the selected message.

import "./message_actions.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal} from "solid-js";

import {$t} from "../i18n.ts";
import {EditIcon, MoreVerticalIcon, MoveIcon, SmilePlusIcon, StarIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {can_move_message, is_content_editable} from "../state/message_permissions.ts";
import type {Message} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";

// What the first control of the pill does, as Zulip's: the user's
// own messages offer editing instead of a reaction.
export function first_control(
    message: Message,
    state: Parameters<typeof is_content_editable>[0],
): "edit" | "move" | "react" | undefined {
    if (message.sender_id !== state.current_user_id) {
        return "react";
    }
    if (is_content_editable(state, message)) {
        return "edit";
    }
    return can_move_message(state, message) ? "move" : undefined;
}

export function MessageControls(props: {
    message: Message;
    message_actions: MessageActions;
}): JSX.Element {
    const {state} = use_app();
    const first = createMemo(() => first_control(props.message, state));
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
                <button
                    type="button"
                    class="message-control message-control-react"
                    aria-label={$t({defaultMessage: "Add emoji reaction (:)"})}
                    data-tooltip={$t({defaultMessage: "Add emoji reaction"})}
                    data-tooltip-hotkey=":"
                    aria-haspopup="dialog"
                    aria-expanded={picker_open() ? "true" : "false"}
                    onClick={(event) => {
                        props.message_actions.toggle_reaction_picker(
                            props.message.id,
                            event.currentTarget,
                        );
                    }}
                >
                    <SmilePlusIcon class="message-control-icon" />
                </button>
            </Show>
            <Show when={first() === "edit"}>
                <button
                    type="button"
                    class="message-control message-control-edit"
                    aria-label={$t({defaultMessage: "Edit message (e)"})}
                    data-tooltip={$t({defaultMessage: "Edit message"})}
                    data-tooltip-hotkey="E"
                    onClick={() => {
                        props.message_actions.start_edit(props.message.id);
                    }}
                >
                    <EditIcon class="message-control-icon" />
                </button>
            </Show>
            <Show when={first() === "move"}>
                <button
                    type="button"
                    class="message-control message-control-move"
                    aria-label={$t({defaultMessage: "Move message (m)"})}
                    data-tooltip={$t({defaultMessage: "Move message"})}
                    data-tooltip-hotkey="M"
                    onClick={() => {
                        props.message_actions.start_move(props.message.id);
                    }}
                >
                    <MoveIcon class="message-control-icon" />
                </button>
            </Show>
            <button
                type="button"
                class="message-control message-control-menu"
                aria-label={$t({defaultMessage: "Message actions"})}
                data-tooltip={$t({defaultMessage: "Message actions"})}
                data-tooltip-hotkey="I"
                aria-haspopup="menu"
                aria-expanded={menu_open() ? "true" : "false"}
                onClick={(event) => {
                    props.message_actions.toggle_menu(props.message.id, event.currentTarget);
                }}
            >
                <MoreVerticalIcon class="message-control-icon" />
            </button>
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
                        ? $t({defaultMessage: "Unstar message"})
                        : $t({defaultMessage: "Star message"})
                }
                data-tooltip-hotkey="Ctrl S"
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
