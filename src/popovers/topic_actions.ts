// What the user can do to a whole topic outside its popover's own
// items: move it with a dialog, and resolve or unresolve it, as
// zulip/zulip's web/src/topic_popover.ts and message_edit.ts
// (Apache-2.0). The topic popover, the recipient headers and the
// keyboard share them.

import {createSignal} from "solid-js";

import {follow_moved_topic} from "../message_actions/move_messages_dialog.tsx";
import type {Narrow} from "../narrow_url.ts";
import {parse_narrow_hash} from "../narrow_url.ts";
import {toggled_resolved_name} from "../resolved_topic.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppActions, AppState} from "../state/types.ts";

export type TopicRef = {channel_id: number; topic: string};

const [moving_topic, set_moving_topic] = createSignal<TopicRef | undefined>(undefined);

// The topic whose move dialog is open, if any.
export {moving_topic};

export function start_topic_move(topic: TopicRef): void {
    set_moving_topic(topic);
}

export function stop_topic_move(): void {
    set_moving_topic(undefined);
}

function topic_key(topic: TopicRef): string {
    return `${topic.channel_id}:${topic.topic.toLowerCase()}`;
}

const [resolving, set_resolving] = createSignal<ReadonlySet<string>>(new Set());

// Whether the topic is being resolved or unresolved, so that its
// controls wait for the server.
export function is_resolving(topic: TopicRef): boolean {
    return resolving().has(topic_key(topic));
}

function mark_resolving(key: string, pending: boolean): void {
    const keys = new Set(resolving());
    if (pending) {
        keys.add(key);
    } else {
        keys.delete(key);
    }
    set_resolving(keys);
}

// The narrow on screen, read from the URL as the router does.
export function current_narrow(state: AppState): Narrow | undefined {
    return parse_narrow_hash(window.location.hash, make_narrow_url_context(state));
}

// Resolves the topic, or unresolves it. A recipient header passes
// a message of the topic; otherwise the server names one. A view of
// the topic follows it to its new name, as in the web app.
export async function toggle_topic_resolved(
    state: AppState,
    actions: AppActions,
    topic: TopicRef,
    message_id?: number,
): Promise<void> {
    const key = topic_key(topic);
    if (resolving().has(key)) {
        return;
    }
    mark_resolving(key, true);
    try {
        const id =
            message_id ?? (await actions.get_topic_message_id(topic.channel_id, topic.topic));
        if (id === undefined) {
            return;
        }
        await actions.toggle_topic_resolved(id, topic.topic);
    } finally {
        mark_resolving(key, false);
    }
    const narrow = current_narrow(state);
    if (narrow !== undefined) {
        follow_moved_topic(
            narrow,
            {stream_id: topic.channel_id, topic: topic.topic},
            {
                topic: toggled_resolved_name(topic.topic),
                stream_id: undefined,
                propagate_mode: "change_all",
                send_notification_to_old_thread: false,
                send_notification_to_new_thread: true,
            },
            state,
        );
    }
}
