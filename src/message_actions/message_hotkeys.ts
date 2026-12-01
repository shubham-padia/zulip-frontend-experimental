// The keyboard shortcuts for the selected message, as Zulip's
// hotkey.ts: e edits (or views the source), i opens the message
// actions menu, m moves, Ctrl+S (Cmd+S on a Mac) stars, + reacts
// with a thumbs up, = toggles the first reaction, : opens the
// reaction picker, > quotes, Shift+U marks as unread from the
// message and l copies its link.

import {is_typing_target} from "../hotkeys/hotkey_dispatcher.ts";
import {can_move_message} from "../state/message_permissions.ts";
import type {AppState} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";

// The command a key press is a shortcut for, if any.
export function message_hotkey(
    event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">,
):
    | "edit"
    | "menu"
    | "move"
    | "star"
    | "thumbs_up"
    | "upvote"
    | "react"
    | "quote"
    | "mark_unread"
    | "copy_link"
    | undefined {
    if (event.altKey) {
        return undefined;
    }
    if (event.ctrlKey || event.metaKey) {
        return !event.shiftKey && event.key.toLowerCase() === "s" ? "star" : undefined;
    }
    switch (event.key) {
        case "e":
            return "edit";
        case "i":
            return "menu";
        case "m":
            return "move";
        case "+":
            return "thumbs_up";
        case "=":
            return "upvote";
        case ":":
            return "react";
        case ">":
            return "quote";
        case "U":
            return "mark_unread";
        case "l":
            return "copy_link";
        default:
            return undefined;
    }
}

// Whether shortcuts for messages are off: while the user types,
// works in a menu, picker or dialog, or edits or moves a message.
function is_busy(event: KeyboardEvent, message_actions: MessageActions): boolean {
    return (
        event.defaultPrevented ||
        is_typing_target(event.target) ||
        (event.target instanceof Element &&
            event.target.closest("[role=menu], [role=dialog], [role=listbox], .emoji-picker") !==
                null) ||
        message_actions.menu() !== undefined ||
        message_actions.reaction_picker() !== undefined ||
        message_actions.moving() !== undefined ||
        message_actions.editing() !== undefined
    );
}

// Listens for the shortcuts until the returned function runs.
export function listen_for_message_hotkeys(
    message_actions: MessageActions,
    state: AppState,
): () => void {
    const on_keydown = (event: KeyboardEvent): void => {
        const command = message_hotkey(event);
        const message_id = message_actions.selected_id();
        if (command === undefined || message_id === undefined || is_busy(event, message_actions)) {
            return;
        }
        const message = state.messages[message_id];
        if (message === undefined || message.is_local_echo) {
            return;
        }
        event.preventDefault();
        switch (command) {
            case "edit":
                message_actions.start_edit(message_id);
                break;
            case "menu":
                message_actions.toggle_menu(message_id);
                break;
            case "move":
                if (can_move_message(state, message)) {
                    message_actions.start_move(message_id);
                }
                break;
            case "star":
                message_actions.toggle_starred(message_id);
                break;
            case "thumbs_up":
                message_actions.react_thumbs_up(message_id);
                break;
            case "upvote":
                message_actions.upvote_first_reaction(message_id);
                break;
            case "react":
                message_actions.toggle_reaction_picker(message_id);
                break;
            case "quote":
                message_actions.quote(message_id);
                break;
            case "mark_unread":
                message_actions.mark_as_unread(message_id);
                break;
            case "copy_link":
                message_actions.copy_link(message_id);
                break;
        }
    };
    window.addEventListener("keydown", on_keydown);
    return () => {
        window.removeEventListener("keydown", on_keydown);
    };
}
