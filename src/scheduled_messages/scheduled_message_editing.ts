// Asks the compose box to edit a scheduled message, such as from the
// scheduled messages view, which has no compose box: the request
// waits until a compose box takes it.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import type {AppState} from "../state/types.ts";

export type ScheduledMessageEditing = {
    // Changes with each request, for a compose box to take it.
    // Reactive.
    request_count: Accessor<number>;
    request_edit: (scheduled_message_id: number) => void;
    // Returns the requested id, and forgets it.
    take_request: () => number | undefined;
};

function create_scheduled_message_editing(): ScheduledMessageEditing {
    // Plain data, so that it reads its own writes at once; the
    // count tells the compose box, which takes the request without
    // writing to what it tracks.
    let pending: number | undefined;
    const [request_count, set_request_count] = createSignal(0);
    return {
        request_count,
        request_edit(scheduled_message_id) {
            pending = scheduled_message_id;
            set_request_count((count) => count + 1);
        },
        take_request() {
            const id = pending;
            pending = undefined;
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
