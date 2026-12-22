// The keyboard shortcuts for the selected message, as Zulip's
// hotkey.ts: e edits (or views the source), i opens the message
// actions menu, m moves, Ctrl+S (Cmd+S on a Mac) stars, + reacts
// with a thumbs up, = toggles the first reaction, : opens the
// reaction picker, > quotes, < forwards, Shift+U marks as unread
// from the message, Shift+M toggles its topic's mute, Shift+L hides
// or shows its link previews, Shift+V shows its read receipts, l
// copies its link, Shift+H opens its edit history, - collapses or
// expands it and v shows its images in the lightbox.

import {paste_context} from "../compose/compose_paste.ts";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {show_lightbox_near_message} from "../lightbox/lightbox_hotkey.ts";
import {asked_to_log_in} from "../login/login_prompt.ts";
import {edit_history_access} from "../message_edit_history/edit_history.ts";
import {open_edit_history} from "../message_edit_history/edit_history_overlay.ts";
import {message_condense} from "../message_feed/condense.ts";
import {ignore_failure} from "../popovers/channel_popover.tsx";
import {can_move_message} from "../state/message_permissions.ts";
import type {AppActions, AppState} from "../state/types.ts";
import {toggled_visibility_policy} from "../views/views_util.ts";

import {can_toggle_link_previews} from "./link_previews.ts";
import type {MessageActions} from "./message_actions.ts";
import type {QuoteTarget} from "./quote_selection.ts";
import {selected_quote_target} from "./quote_selection.ts";

type MessageCommand =
    | "edit"
    | "menu"
    | "move"
    | "star"
    | "thumbs_up"
    | "upvote"
    | "react"
    | "quote"
    | "forward"
    | "mark_unread"
    | "toggle_topic_mute"
    | "toggle_link_previews"
    | "read_receipts"
    | "copy_link"
    | "edit_history"
    | "toggle_collapse"
    | "show_lightbox";

// By the hotkeys dispatcher's names for keys. The dispatcher names
// Ctrl+S only off a Mac, and Cmd+S only on one.
const message_commands = new Map<string, MessageCommand>([
    ["E", "edit"],
    ["I", "menu"],
    ["M", "move"],
    ["Ctrl+S", "star"],
    ["Cmd+S", "star"],
    ["+", "thumbs_up"],
    ["=", "upvote"],
    [":", "react"],
    [">", "quote"],
    ["<", "forward"],
    ["Shift+U", "mark_unread"],
    ["Shift+M", "toggle_topic_mute"],
    ["Shift+L", "toggle_link_previews"],
    ["Shift+V", "read_receipts"],
    ["L", "copy_link"],
    ["Shift+H", "edit_history"],
    ["-", "toggle_collapse"],
    ["V", "show_lightbox"],
]);

// The command a key is a shortcut for, if any.
export function message_hotkey(key: string): MessageCommand | undefined {
    return message_commands.get(key);
}

// Whether the user edits or moves a message, works in its menu
// or reaction picker, or reads its read receipts, which take the
// keys.
function is_busy(message_actions: MessageActions): boolean {
    return (
        message_actions.menu() !== undefined ||
        message_actions.reaction_picker() !== undefined ||
        message_actions.moving() !== undefined ||
        message_actions.read_receipts() !== undefined ||
        message_actions.reporting() !== undefined ||
        message_actions.editing() !== undefined
    );
}

// Handles the shortcuts while the calling feed is mounted. The
// dispatcher leaves them alone while the user types, or while a
// menu, picker or dialog has the keys.
export function use_message_hotkeys(
    message_actions: MessageActions,
    state: AppState,
    actions: AppActions,
): void {
    const condense = message_condense({state, actions});
    // As in the web app, > and < act on the selection, wherever it is
    // in the feed.
    function quote_target(selected_id: number): QuoteTarget {
        return selected_quote_target(paste_context(state)) ?? {message_ids: [selected_id]};
    }
    use_hotkeys({
        keys: message_commands.keys().toArray(),
        priority: hotkey_priority.feed,
        run(key) {
            const command = message_hotkey(key);
            const message_id = message_actions.selected_id();
            if (command === undefined || message_id === undefined || is_busy(message_actions)) {
                return false;
            }
            const message = state.messages[message_id];
            if (message === undefined || message.is_local_echo) {
                return false;
            }
            switch (command) {
                case "edit":
                    message_actions.start_edit(message_id);
                    break;
                case "menu":
                    message_actions.toggle_menu(message_id);
                    break;
                case "move":
                    if (!can_move_message(state, message)) {
                        return false;
                    }
                    message_actions.start_move(message_id);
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
                    message_actions.quote(quote_target(message_id));
                    break;
                case "forward":
                    message_actions.forward(quote_target(message_id));
                    break;
                case "mark_unread":
                    message_actions.mark_as_unread(message_id);
                    break;
                case "toggle_topic_mute":
                    // As the web app's user_topics_ui: only a topic of a
                    // subscribed channel has a visibility policy.
                    if (
                        message.type !== "stream" ||
                        state.channels[message.stream_id] === undefined
                    ) {
                        return false;
                    }
                    if (asked_to_log_in(state)) {
                        return true;
                    }
                    void ignore_failure(
                        actions.set_topic_visibility_policy(
                            message.stream_id,
                            message.topic,
                            toggled_visibility_policy(state, message.stream_id, message.topic),
                        ),
                    );
                    break;
                case "toggle_link_previews":
                    if (!can_toggle_link_previews(state, message)) {
                        return false;
                    }
                    message_actions.toggle_hide_link_previews(message_id);
                    break;
                case "read_receipts":
                    message_actions.toggle_read_receipts(message_id);
                    break;
                case "copy_link":
                    message_actions.copy_link(message_id);
                    break;
                case "edit_history":
                    if (edit_history_access(state, message) === undefined) {
                        return false;
                    }
                    open_edit_history(state, message_id);
                    break;
                case "toggle_collapse":
                    if (message.is_me_message) {
                        return false;
                    }
                    condense.toggle_collapse(message);
                    break;
                case "show_lightbox":
                    return show_lightbox_near_message(message_id, state, actions);
            }
            return true;
        },
    });
}
