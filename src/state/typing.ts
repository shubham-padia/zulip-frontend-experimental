// Who is typing to the current user, as zulip/zulip's
// web/src/typing_data.ts and typing_events.ts (Apache-2.0). See
// https://zulip.com/api/set-typing-status and Zulip's typing
// indicators docs:
// https://zulip.readthedocs.io/en/latest/subsystems/typing-indicators.html

import type {TypingEditMessageEvent, TypingEvent} from "../api/server_events.ts";
import {narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {pm_lookup_key_from_user_ids} from "../people.ts";
import {sorted_ids} from "../util.ts";

import type {AppState} from "./types.ts";

type TypingState = Pick<
    AppState,
    "current_user_id" | "muted_user_ids" | "typing_user_ids" | "users"
>;

// Names the conversation of a typing event or a narrow. Topics that
// differ only in case are the same topic.
function topic_typing_key(stream_id: number, topic: string): string {
    return `topic:${stream_id}:${topic.toLowerCase()}`;
}

function direct_typing_key(user_ids: readonly number[], current_user_id: number): string {
    return `dm:${pm_lookup_key_from_user_ids(user_ids, current_user_id)}`;
}

export function typing_key(event: TypingEvent, current_user_id: number): string {
    if (event.message_type === "stream") {
        return topic_typing_key(event.stream_id, event.topic);
    }
    return direct_typing_key(
        event.recipients.map((user) => user.user_id),
        current_user_id,
    );
}

// Names the message of a message edit typing event.
function message_edit_typing_key(message_id: number): string {
    return `edit:${message_id}`;
}

// The conversation or message, and the typist, of a typing event.
function typist_of(
    event: TypingEvent | TypingEditMessageEvent,
    current_user_id: number,
): {key: string; user_id: number} {
    if (event.type === "typing_edit_message") {
        return {key: message_edit_typing_key(event.message_id), user_id: event.sender_id};
    }
    return {key: typing_key(event, current_user_id), user_id: event.sender.user_id};
}

export function add_typist(draft: AppState, key: string, user_id: number): void {
    const typists = (draft.typing_user_ids[key] ??= []);
    if (!typists.includes(user_id)) {
        typists.push(user_id);
        typists.sort((a, b) => a - b);
    }
}

export function remove_typist(draft: AppState, key: string, user_id: number): void {
    const typists = draft.typing_user_ids[key];
    if (typists === undefined) {
        return;
    }
    const index = typists.indexOf(user_id);
    if (index !== -1) {
        typists.splice(index, 1);
    }
    if (typists.length === 0) {
        Reflect.deleteProperty(draft.typing_user_ids, key);
    }
}

// Applies a typing event, or a message edit typing event, as
// Zulip's server_events_dispatch. The server sends the typist their
// own events too, which the client ignores, as the web app does.
export function apply_typing(draft: AppState, event: TypingEvent | TypingEditMessageEvent): void {
    const {key, user_id} = typist_of(event, draft.current_user_id);
    if (user_id === draft.current_user_id) {
        return;
    }
    if (event.op === "start") {
        add_typist(draft, key, user_id);
    } else {
        remove_typist(draft, key, user_id);
    }
}

// Whether another user is editing the message, as Zulip's
// typing_data.is_message_editing.
export function is_message_being_edited(
    state: Pick<AppState, "typing_user_ids">,
    message_id: number,
): boolean {
    return state.typing_user_ids[message_edit_typing_key(message_id)] !== undefined;
}

function has_all_direct_messages(narrow: Narrow): boolean {
    return (
        narrow.kind === "filter" &&
        narrow.terms.some(
            (term) => term.operator === "is" && term.operand === "dm" && !term.negated,
        )
    );
}

function conversation_typists(state: TypingState, narrow: Narrow): number[] {
    const {user_ids} = narrow_place(narrow);
    if (user_ids !== undefined) {
        return state.typing_user_ids[direct_typing_key(user_ids, state.current_user_id)] ?? [];
    }
    if (narrow.kind === "topic") {
        return state.typing_user_ids[topic_typing_key(narrow.channel_id, narrow.topic)] ?? [];
    }
    if (!has_all_direct_messages(narrow)) {
        return [];
    }
    const typists = Object.entries(state.typing_user_ids)
        .filter(([key]) => key.startsWith("dm:"))
        .flatMap(([, ids]) => ids ?? []);
    return sorted_ids(typists);
}

// The users typing in a narrow, sorted by id, as
// typing_events.get_users_typing_for_narrow: in a topic, a direct
// message conversation or a search in one, or all direct messages,
// and nowhere else. Muted users, and users the client does not know,
// are left out.
export function narrow_typists(state: TypingState, narrow: Narrow): number[] {
    return conversation_typists(state, narrow).filter(
        (user_id) => state.muted_user_ids[user_id] !== true && state.users[user_id] !== undefined,
    );
}

export type TypingExpiry = {
    // Starts, restarts or cancels the timers of a poll's typing
    // events, after they were applied.
    note_events: (events: readonly (TypingEvent | TypingEditMessageEvent)[]) => void;
    // Cancels every timer.
    stop: () => void;
};

// Removes a typist when no "start" came for the expiry period, so a
// lost "stop" does not leave them typing forever. The web app keeps
// one timer for each conversation; this keeps one for each typist,
// so that one typist's "start" does not keep another shown.
export function create_typing_expiry(options: {
    state: Pick<AppState, "current_user_id" | "realm">;
    update: (change: (draft: AppState) => void) => void;
}): TypingExpiry {
    const {state, update} = options;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();

    function cancel(timer_key: string): void {
        clearTimeout(timers.get(timer_key));
        timers.delete(timer_key);
    }

    return {
        note_events(events) {
            for (const event of events) {
                const {key, user_id} = typist_of(event, state.current_user_id);
                if (user_id === state.current_user_id) {
                    continue;
                }
                const timer_key = `${key} ${user_id}`;
                cancel(timer_key);
                if (event.op === "stop") {
                    continue;
                }
                const timer = setTimeout(() => {
                    timers.delete(timer_key);
                    update((draft) => {
                        remove_typist(draft, key, user_id);
                    });
                }, state.realm.server_typing_started_expiry_period_milliseconds);
                timers.set(timer_key, timer);
            }
        },
        stop() {
            for (const timer of timers.values()) {
                clearTimeout(timer);
            }
            timers.clear();
        },
    };
}
