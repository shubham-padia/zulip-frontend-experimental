// The controls on a message, as Zulip's message_controls.hbs: for
// the user's own messages, edit, or move where only that is allowed;
// for others' messages, add a reaction; then the message actions
// menu and the star. In the Frosted look, they float in a pill at
// the top right of the message, which shows on hover, on focus and
// on the selected message. Each control has a Frosted tooltip with
// its keyboard shortcut, as the web app's tooltip_templates.hbs.

import "./message_actions.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, createSignal} from "solid-js";

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {$t} from "../i18n.ts";
import {EditIcon, MoreVerticalIcon, MoveIcon, SmilePlusIcon, StarIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {
    can_move_message,
    is_content_editable,
    is_in_archived_channel,
} from "../state/message_permissions.ts";
import type {Message} from "../state/types.ts";
import {create_tooltip} from "../tooltips/tooltip.tsx";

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

// A control's tooltip: what it does, then its keys, as the web app's
// tooltip_hotkey_hints, where Ctrl shows as ⌘ on a Mac.
export function control_tooltip_keys(keys: readonly string[], is_mac: boolean): string[] {
    return keys.map((key) => (is_mac && key === "Ctrl" ? "⌘" : key));
}

function ControlTooltip(props: {
    tooltip: ReturnType<typeof create_tooltip>;
    label: string;
    keys: readonly string[];
    hidden?: boolean;
}): JSX.Element {
    const keys = control_tooltip_keys(props.keys, has_mac_keyboard());
    return (
        // As the web app, no tooltip while the control's menu or
        // picker is open.
        <Show when={props.hidden !== true}>
            <props.tooltip.Tooltip>
                {() => (
                    <>
                        {props.label}
                        <For each={keys}>{(key) => <kbd class="tooltip-hotkey">{key}</kbd>}</For>
                    </>
                )}
            </props.tooltip.Tooltip>
        </Show>
    );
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
    const tooltip = (): ReturnType<typeof create_tooltip> => create_tooltip({placement: "top"});
    const react_tooltip = tooltip();
    const edit_tooltip = tooltip();
    const move_tooltip = tooltip();
    const menu_tooltip = tooltip();
    const star_tooltip = tooltip();

    return (
        <div
            class="message-controls"
            role="group"
            aria-label={$t({defaultMessage: "Message actions"})}
        >
            <Show when={first() === "react"}>
                <button
                    {...react_tooltip.anchor_props}
                    type="button"
                    class="message-control message-control-react"
                    aria-label={$t({defaultMessage: "Add emoji reaction (:)"})}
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
                    <ControlTooltip
                        tooltip={react_tooltip}
                        label={$t({defaultMessage: "Add emoji reaction"})}
                        keys={[":"]}
                        hidden={picker_open()}
                    />
                </button>
            </Show>
            <Show when={first() === "edit"}>
                <button
                    {...edit_tooltip.anchor_props}
                    type="button"
                    class="message-control message-control-edit"
                    aria-label={$t({defaultMessage: "Edit message (e)"})}
                    onClick={() => {
                        props.message_actions.set_opened_from("control");
                        props.message_actions.start_edit(props.message.id);
                    }}
                >
                    <EditIcon class="message-control-icon" />
                    <ControlTooltip
                        tooltip={edit_tooltip}
                        label={$t({defaultMessage: "Edit message"})}
                        keys={["E"]}
                    />
                </button>
            </Show>
            <Show when={first() === "move"}>
                <button
                    {...move_tooltip.anchor_props}
                    type="button"
                    class="message-control message-control-move"
                    aria-label={$t({defaultMessage: "Move message (m)"})}
                    onClick={() => {
                        props.message_actions.start_move(props.message.id);
                    }}
                >
                    <MoveIcon class="message-control-icon" />
                    <ControlTooltip
                        tooltip={move_tooltip}
                        label={$t({defaultMessage: "Move message"})}
                        keys={["M"]}
                    />
                </button>
            </Show>
            <button
                {...menu_tooltip.anchor_props}
                type="button"
                class="message-control message-control-menu"
                aria-label={$t({defaultMessage: "Message actions"})}
                aria-haspopup="menu"
                aria-expanded={menu_open() ? "true" : "false"}
                onClick={(event) => {
                    props.message_actions.toggle_menu(props.message.id, event.currentTarget);
                }}
            >
                <MoreVerticalIcon class="message-control-icon" />
                <ControlTooltip
                    tooltip={menu_tooltip}
                    label={$t({defaultMessage: "Message actions"})}
                    keys={["I"]}
                    hidden={menu_open()}
                />
            </button>
            <button
                {...star_tooltip.anchor_props}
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
                <ControlTooltip
                    tooltip={star_tooltip}
                    label={
                        starred()
                            ? $t({defaultMessage: "Unstar this message"})
                            : $t({defaultMessage: "Star this message"})
                    }
                    keys={["Ctrl", "S"]}
                />
            </button>
        </div>
    );
}
