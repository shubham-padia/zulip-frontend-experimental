// Moves of messages to another topic or channel, as the server's
// update_message events tell of them, for views that follow the
// messages they show, as zulip/zulip's web/src/message_events.ts
// (Apache-2.0) renarrows the view.

import type {ServerEvent} from "../api/server_events.ts";

import type {MessageMove} from "./types.ts";

export type TopicPlace = {stream_id: number; topic: string};

export type MessagesMoved = {
    message_ids: number[];
    from: TopicPlace;
    to: TopicPlace;
    propagate_mode: MessageMove["propagate_mode"];
    // Who moved them, if a user did.
    user_id?: number | undefined;
};

// The moves in a poll's events, in order.
export function moves_of(events: readonly ServerEvent[]): MessagesMoved[] {
    const moves: MessagesMoved[] = [];
    for (const event of events) {
        if (
            event.type !== "update_message" ||
            event.stream_id === undefined ||
            event.orig_subject === undefined ||
            (event.subject === undefined && event.new_stream_id === undefined)
        ) {
            continue;
        }
        moves.push({
            message_ids: event.message_ids,
            from: {stream_id: event.stream_id, topic: event.orig_subject},
            to: {
                stream_id: event.new_stream_id ?? event.stream_id,
                topic: event.subject ?? event.orig_subject,
            },
            propagate_mode: event.propagate_mode ?? "change_one",
            user_id: event.user_id ?? undefined,
        });
    }
    return moves;
}

type Listener = (move: MessagesMoved) => void;

const listeners = new Set<Listener>();

// Calls the listener with each move, before the state shows it,
// until the returned function is called.
export function on_messages_moved(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function notify_messages_moved(moves: readonly MessagesMoved[]): void {
    for (const move of moves) {
        for (const listener of listeners) {
            listener(move);
        }
    }
}
