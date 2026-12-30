// The controls on a message, as Zulip's message_controls.hbs, in a
// toolbar that floats at the top right of the message on hover, on focus
// and on the selected message: the emoji the user uses the most, another
// reaction, then edit, or move where only that is allowed, for the
// user's own messages, and quote for others; the star, and the message
// actions menu. Each control has a tooltip with its keyboard shortcut,
// as the web app's tooltip_templates.hbs.

import "./message_actions.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal} from "solid-js";

import {paste_context} from "../compose/compose_paste.ts";
import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {
    EditLineIcon,
    MoreHorizontalIcon,
    MoveIcon,
    QuoteMessageIcon,
    SmilePlusIcon,
    StarIcon,
} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {
    can_move_message,
    is_content_editable,
    is_in_archived_channel,
    seconds_to_next_limit,
} from "../state/message_permissions.ts";
import type {AppState, Message} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";
import {get_quote_menu_selection, selected_quote_target} from "./quote_selection.ts";
import {ToolbarReactions} from "./toolbar_reactions.tsx";

// Messages in archived channels take no new reactions.
export function can_add_reaction(state: AppState, message: Message): boolean {
    return !is_in_archived_channel(state, message);
}

// What the toolbar offers to do with the text, as Zulip's first
// control: the user's own messages offer editing. Others can be quoted,
// except by a spectator, who can't write.
export function text_control(
    state: AppState,
    message: Message,
): "edit" | "move" | "quote" | undefined {
    if (message.sender_id === state.current_user_id && !is_in_archived_channel(state, message)) {
        if (is_content_editable(state, message)) {
            return "edit";
        }
        if (can_move_message(state, message)) {
            return "move";
        }
    }
    // Nothing while an edit is being saved, so that a second click on
    // the edit button does not quote.
    return state.is_spectator || message.pending_edit !== undefined ? undefined : "quote";
}

// Timers stand still while the computer sleeps, so a long wait is
// checked on the way.
const LONGEST_WAIT_MS = 60_000;

// The same, also once a time limit has passed, as Zulip's
// change_edit_content_button.
function create_text_control(message: () => Message): () => ReturnType<typeof text_control> {
    const {state} = use_app();
    const [checked, set_checked] = createSignal({}, {equals: false});
    const control = createMemo(() => {
        checked();
        return text_control(state, message());
    });
    createEffect(
        () => {
            checked();
            const seconds =
                control() === "edit" || control() === "move"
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
    return control;
}

// Whether the feed is too narrow for the whole toolbar. The style sheet
// leaves the star and the menu then.
export function has_short_toolbar(): boolean {
    return (
        typeof window.matchMedia === "function" &&
        window.matchMedia("(width < 576px) or ((width >= 768px) and (width < 849px))").matches
    );
}

// One control. Its label for screen readers names the key too; its
// tooltip shows the keys apart.
function MessageControl(props: {
    kind: "react" | "edit" | "move" | "quote" | "menu";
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
    // Whether the pointer, the focus or the selection has been on the
    // message. Before, its emoji are not drawn, as most messages of a
    // feed never show their toolbar.
    was_used: boolean;
}): JSX.Element {
    const {state} = use_app();
    const control = create_text_control(() => props.message);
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
            <Show
                when={
                    props.was_used &&
                    !state.is_spectator &&
                    // Their names would not fit.
                    state.user_settings.emojiset !== "text" &&
                    can_add_reaction(state, props.message)
                }
            >
                <ToolbarReactions
                    message_id={props.message.id}
                    message_actions={props.message_actions}
                />
            </Show>
            <Show when={can_add_reaction(state, props.message)}>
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
            <Show when={control() === "edit"}>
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
            <Show when={control() === "move"}>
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
            <Show when={control() === "quote"}>
                <MessageControl
                    kind="quote"
                    label={$t({defaultMessage: "Quote message (>)"})}
                    tooltip={$t({defaultMessage: "Quote message"})}
                    hotkey=">"
                    icon={QuoteMessageIcon}
                    on_click={() => {
                        // As in the menu, or the part of it that is
                        // selected.
                        const selected = selected_quote_target(paste_context(state));
                        props.message_actions.quote(
                            get_quote_menu_selection(props.message.id, selected).target,
                        );
                    }}
                />
            </Show>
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
            <MessageControl
                kind="menu"
                label={$t({defaultMessage: "Message actions"})}
                tooltip={$t({defaultMessage: "Message actions"})}
                hotkey="I"
                icon={MoreHorizontalIcon}
                popup="menu"
                is_open={menu_open()}
                on_click={(button) => {
                    props.message_actions.toggle_menu(props.message.id, button);
                }}
            />
        </div>
    );
}
