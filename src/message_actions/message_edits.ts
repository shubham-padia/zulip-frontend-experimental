// The message being edited, and what the user typed in unfinished
// edits. As zulip/zulip's web/src/message_edit.ts (Apache-2.0), an
// edit outlives the row that shows it: the row goes away when the
// user scrolls far from it, opens another view, or the client
// registers again, and the edit is there when the row comes back.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import type {AppState} from "../state/types.ts";

export type EditMode = "edit" | "source";

export type EditingMessage = {
    message_id: number;
    mode: EditMode;
};

export type TypedEdit = {
    content: string;
    // The message's Markdown when the edit started, which tells of
    // changes made to it meanwhile.
    original: string | undefined;
    // Why saving this text failed, after the editor closed.
    error?: string;
};

export type MessageEdits = {
    // Reactive.
    editing: Accessor<EditingMessage | undefined>;
    start: (editing: EditingMessage) => void;
    // Closes the editor, and forgets what was typed in it.
    stop: () => void;
    // What the user typed for this message, if they have not saved
    // or cancelled it.
    typed: (message_id: number) => TypedEdit | undefined;
    keep_typed: (message_id: number, typed: TypedEdit) => void;
    // Whether the user started an edit and has not finished it.
    has_unfinished: () => boolean;
    // Whether an editor that now shows should take the focus: once
    // for each start, and not when its row comes back.
    take_focus: () => boolean;
};

function create_message_edits(): MessageEdits {
    const [editing, set_editing] = createSignal<EditingMessage | undefined>(undefined);
    // Plain data, so that it reads its own writes at once.
    let current: EditingMessage | undefined;
    let wants_focus = false;
    const typed_edits = new Map<number, TypedEdit>();
    return {
        editing,
        start(message) {
            current = message;
            wants_focus = true;
            set_editing(message);
        },
        stop() {
            if (current !== undefined) {
                typed_edits.delete(current.message_id);
            }
            current = undefined;
            set_editing(undefined);
        },
        typed: (message_id) => typed_edits.get(message_id),
        keep_typed(message_id, typed) {
            typed_edits.set(message_id, typed);
        },
        has_unfinished: () => current?.mode === "edit" || typed_edits.size > 0,
        take_focus() {
            const wanted = wants_focus;
            wants_focus = false;
            return wanted;
        },
    };
}

const edits_by_state = new WeakMap<AppState, MessageEdits>();

// The edits of a session, shared by its feeds.
export function message_edits(state: AppState): MessageEdits {
    let edits = edits_by_state.get(state);
    if (edits === undefined) {
        edits = create_message_edits();
        edits_by_state.set(state, edits);
    }
    return edits;
}
