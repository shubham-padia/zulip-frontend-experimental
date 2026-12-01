// Asks the compose box to edit a scheduled message, such as from the
// scheduled messages view, which has no compose box: the request
// waits until a compose box takes it.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import type {AppState} from "../state/types.ts";

export type ScheduledMessageEditing = {
    // The id of a scheduled message to edit, until a compose box
    // takes it. Reactive.
    requested_id: Accessor<number | undefined>;
    request_edit: (scheduled_message_id: number) => void;
    // Returns the requested id, and forgets it.
    take_request: () => number | undefined;
};

function create_scheduled_message_editing(): ScheduledMessageEditing {
    // Plain data, so that it reads its own writes at once; the
    // signal tells the compose box.
    let pending: number | undefined;
    const [requested_id, set_requested_id] = createSignal<number | undefined>(undefined);
    return {
        requested_id,
        request_edit(scheduled_message_id) {
            pending = scheduled_message_id;
            set_requested_id(scheduled_message_id);
        },
        take_request() {
            const id = pending;
            pending = undefined;
            set_requested_id(undefined);
            return id;
        },
    };
}

const editing_by_state = new WeakMap<AppState, ScheduledMessageEditing>();

// The requests of a session, shared by its components.
export function scheduled_message_editing(state: AppState): ScheduledMessageEditing {
    let editing = editing_by_state.get(state);
    if (editing === undefined) {
        editing = create_scheduled_message_editing();
        editing_by_state.set(state, editing);
    }
    return editing;
}
