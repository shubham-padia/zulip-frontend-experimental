// What the user can do to a whole topic outside its popover's own
// items: move it with a dialog, and resolve or unresolve it, as
// zulip/zulip's web/src/topic_popover.ts and message_edit.ts
// (Apache-2.0). The topic popover, the recipient headers and the
// keyboard share them.

import {createSignal} from "solid-js";

import {move_time_limit_of} from "../api/messages.ts";
import type {Narrow} from "../narrow_url.ts";
import {parse_narrow_hash} from "../narrow_url.ts";
import {is_resolved, toggled_resolved_name} from "../resolved_topic.ts";
import {shown_view_hash} from "../routing/beside_inbox.ts";
import {hash_or_home_view} from "../routing/home_view.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppActions, AppState} from "../state/types.ts";
import {topic_key} from "../topics.ts";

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

const [summarized_topic, set_summarized_topic] = createSignal<TopicRef | undefined>(undefined);

// The topic whose AI summary is open, if any.
export {summarized_topic};

export function start_topic_summary(topic: TopicRef): void {
    set_summarized_topic(topic);
}

export function stop_topic_summary(): void {
    set_summarized_topic(undefined);
}

// The dialogs of resolving a topic: what resolving does, the first
// time, and that the topic is too old for the user to change.
export type ResolveDialog =
    | {kind: "intro"; topic: TopicRef; message_id: number | undefined}
    | {kind: "time_limit"; is_resolved: boolean};

const [resolve_dialog, set_resolve_dialog] = createSignal<ResolveDialog | undefined>(undefined);
export {resolve_dialog};

export function close_resolve_dialog(): void {
    set_resolve_dialog(undefined);
}

// The name of the one-time notice on what resolving does.
const intro_resolve_topic_notice = "intro_resolve_topic";

const [resolving, set_resolving] = createSignal<ReadonlySet<string>>(new Set());

// Whether the topic is being resolved or unresolved, so that its
// controls wait for the server.
export function is_resolving(topic: TopicRef): boolean {
    return resolving().has(topic_key(topic.channel_id, topic.topic));
}

function mark_resolving(topic: TopicRef, pending: boolean): void {
    const keys = new Set(resolving());
    // The topic shows its new name before the server has it.
    for (const name of [topic.topic, toggled_resolved_name(topic.topic)]) {
        const key = topic_key(topic.channel_id, name);
        if (pending) {
            keys.add(key);
        } else {
            keys.delete(key);
        }
    }
    set_resolving(keys);
}

// The narrow on screen, read from its link as the router does.
export function current_narrow(state: AppState): Narrow | undefined {
    return parse_narrow_hash(
        hash_or_home_view(shown_view_hash(), state),
        make_narrow_url_context(state),
    );
}

// As the web app's message_edit.toggle_resolve_topic, which explains
// resolving to a user who has not done it before.
export async function toggle_topic_resolved(
    state: Pick<AppState, "one_time_notices">,
    actions: AppActions,
    topic: TopicRef,
    message_id?: number,
): Promise<void> {
    if (
        !is_resolved(topic.topic) &&
        state.one_time_notices[intro_resolve_topic_notice] === true &&
        !is_resolving(topic)
    ) {
        set_resolve_dialog({kind: "intro", topic, message_id});
        try {
            await actions.mark_one_time_notice_as_read(intro_resolve_topic_notice);
        } catch {
            // The dialog then shows once more after a reload.
        }
        return;
    }
    await do_toggle_topic_resolved(actions, topic, message_id);
}

// Resolves the topic, or unresolves it. A recipient header passes
// a message of the topic; otherwise the server names one. A view of
// the topic follows it to its new name, from the server's events.
export async function do_toggle_topic_resolved(
    actions: AppActions,
    topic: TopicRef,
    message_id: number | undefined,
): Promise<void> {
    if (is_resolving(topic)) {
        return;
    }
    mark_resolving(topic, true);
    try {
        const id =
            message_id ?? (await actions.get_topic_message_id(topic.channel_id, topic.topic));
        if (id === undefined) {
            close_resolve_dialog();
            return;
        }
        await actions.toggle_topic_resolved(id, topic.topic);
        close_resolve_dialog();
    } catch (error) {
        if (move_time_limit_of(error) === undefined) {
            throw error;
        }
        set_resolve_dialog({kind: "time_limit", is_resolved: is_resolved(topic.topic)});
    } finally {
        mark_resolving(topic, false);
    }
}
