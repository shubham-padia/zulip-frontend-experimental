// Typing notifications while the user edits a message, ported from
// zulip/zulip's typing.ts and typing_status.update_editing_status
// (Apache-2.0). On each change to the edit field, "start" goes at
// once and then every server_typing_started_wait_period_milliseconds;
// "stop" goes when the user pauses for
// server_typing_stopped_wait_period_milliseconds, or closes the field.

import {onCleanup} from "solid-js";

import {message_edit_typing_feature_level} from "../api/typing.ts";
import {use_app} from "../state/app_context.ts";
import type {AppState, Message} from "../state/types.ts";

// The user's typing notification setting for the message's kind, on a
// server that has message edit typing notifications.
export function message_edit_typing_notifications_enabled(
    message: Pick<Message, "type">,
    state: Pick<AppState, "realm" | "user_settings">,
): boolean {
    if (state.realm.zulip_feature_level < message_edit_typing_feature_level) {
        return false;
    }
    return message.type === "stream"
        ? state.user_settings.send_stream_typing_notifications
        : state.user_settings.send_private_typing_notifications;
}

export type EditTypingWorker = {
    now: () => number;
    notify: (op: "start" | "stop") => void;
    set_timeout: (callback: () => void, milliseconds: number) => number;
    clear_timeout: (timer: number) => void;
};

export type EditTypingStatus = {
    // Called on each change to the field's text.
    on_input: (periods: {started_wait: number; stopped_wait: number}) => void;
    // Sends "stop" if "start" went and no "stop" since.
    stop: () => void;
};

export function create_edit_typing_status(worker: EditTypingWorker): EditTypingStatus {
    let current: {next_start_time: number; idle_timer: number} | undefined;

    function stop(): void {
        if (current !== undefined) {
            worker.clear_timeout(current.idle_timer);
            current = undefined;
            worker.notify("stop");
        }
    }

    return {
        on_input(periods) {
            const now = worker.now();
            if (current === undefined) {
                worker.notify("start");
                current = {
                    next_start_time: now + periods.started_wait,
                    idle_timer: worker.set_timeout(stop, periods.stopped_wait),
                };
                return;
            }
            if (now > current.next_start_time) {
                worker.notify("start");
                current.next_start_time = now + periods.started_wait;
            }
            worker.clear_timeout(current.idle_timer);
            current.idle_timer = worker.set_timeout(stop, periods.stopped_wait);
        },
        stop,
    };
}

// The typing notifications of an edit field for the message, which
// stop when the field goes away.
export function use_message_edit_typing(message_id: () => number): {on_input: () => void} {
    const {state, actions} = use_app();
    const status = create_edit_typing_status({
        now: () => Date.now(),
        notify(op) {
            actions.set_message_edit_typing_status(message_id(), op);
        },
        set_timeout: (callback, milliseconds) => window.setTimeout(callback, milliseconds),
        clear_timeout(timer) {
            window.clearTimeout(timer);
        },
    });
    onCleanup(status.stop);
    return {
        on_input() {
            const message = state.messages[message_id()];
            if (
                message === undefined ||
                !message_edit_typing_notifications_enabled(message, state)
            ) {
                return;
            }
            status.on_input({
                started_wait: state.realm.server_typing_started_wait_period_milliseconds,
                stopped_wait: state.realm.server_typing_stopped_wait_period_milliseconds,
            });
        },
    };
}
