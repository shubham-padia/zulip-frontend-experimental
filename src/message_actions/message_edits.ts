// The messages being edited, and what the user typed in unfinished
// edits. As zulip/zulip's web/src/message_edit.ts (Apache-2.0), an
// edit outlives the row that shows it: the row goes away when the
// user scrolls far from it, opens another view, or the client
// registers again, and the edit is there when the row comes back.

import {createSignal} from "solid-js";

import type {AppState} from "../state/types.ts";

export type EditMode = "edit" | "source";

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
    mode: (message_id: number) => EditMode | undefined;
    // The same at once, for code.
    is_open: (message_id: number) => boolean;
    // The editor takes the focus, unless told not to.
    start: (message_id: number, mode: EditMode, options?: {take_focus: boolean}) => void;
    // Closes the editor, and forgets what was typed in it.
    stop: (message_id: number) => void;
    // What the user typed for this message, if they have not saved
    // or cancelled it.
    typed: (message_id: number) => TypedEdit | undefined;
    keep_typed: (message_id: number, typed: TypedEdit) => void;
    // The height that the user gave a message's editor by dragging its
    // corner, as a CSS length, which it keeps until the window's size changes.
    height: (message_id: number) => string | undefined;
    keep_height: (message_id: number, height: string) => void;
    forget_heights: () => void;
    // Whether the user started an edit and has not finished it.
    has_unfinished: () => boolean;
    // Whether a message's editor that now shows should take the focus:
    // once for each start, and not when its row comes back.
    take_focus: (message_id: number) => boolean;
    // The editor that has the focus takes it again in the next feed.
    keep_focus: () => void;
};

function create_message_edits(): MessageEdits {
    const [editing, set_editing] = createSignal<ReadonlyMap<number, EditMode>>(new Map());
    // Plain data, so that it reads its own writes at once.
    const current = new Map<number, EditMode>();
    let wants_focus: number | undefined;
    const typed_edits = new Map<number, TypedEdit>();
    const heights = new Map<number, string>();
    return {
        mode: (message_id) => editing().get(message_id),
        is_open: (message_id) => current.has(message_id),
        start(message_id, mode, options) {
            current.set(message_id, mode);
            if (options?.take_focus !== false) {
                wants_focus = message_id;
            }
            set_editing(new Map(current));
        },
        stop(message_id) {
            typed_edits.delete(message_id);
            current.delete(message_id);
            set_editing(new Map(current));
        },
        typed: (message_id) => typed_edits.get(message_id),
        keep_typed(message_id, typed) {
            typed_edits.set(message_id, typed);
        },
        height: (message_id) => heights.get(message_id),
        keep_height(message_id, height) {
            heights.set(message_id, height);
        },
        forget_heights() {
            heights.clear();
        },
        has_unfinished: () => typed_edits.size > 0 || [...current.values()].includes("edit"),
        take_focus(message_id) {
            if (wants_focus !== message_id) {
                return false;
            }
            wants_focus = undefined;
            return true;
        },
        keep_focus() {
            const row = document.activeElement
                ?.closest(".message-edit-form")
                ?.closest<HTMLElement>("[data-message-id]");
            if (row !== null && row !== undefined) {
                wants_focus = Number(row.dataset["messageId"]);
            }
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
