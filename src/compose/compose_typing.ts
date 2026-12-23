// Typing notifications from the compose box, ported from zulip/zulip's
// typing.ts and typing_status.ts (Apache-2.0). While the user types,
// "start" goes to the recipients at once and then every
// server_typing_started_wait_period_milliseconds; "stop" goes when
// the user pauses for server_typing_stopped_wait_period_milliseconds,
// changes recipients, sends or closes the box.

import type {TypingRecipient} from "../api/typing.ts";
import type {PermissionState} from "../state/message_permissions.ts";
import {can_post_messages_in_channel} from "../state/message_permissions.ts";
import {can_use_empty_topic} from "../state/topics_policy.ts";
import type {AppState} from "../state/types.ts";
import {lower_same} from "../util.ts";

import type {ComposeRecipient} from "./compose_recipient.ts";

// As Zulip's typing.get_recipient and is_valid_conversation: whom
// the user is typing to, or undefined when the box is empty or has
// no valid recipient, or the user turned the notifications off.
export function typing_recipient(
    recipient: ComposeRecipient,
    content: string,
    state: PermissionState & Pick<AppState, "user_settings">,
): TypingRecipient | undefined {
    if (content === "") {
        return undefined;
    }
    if (recipient.kind === "dm") {
        if (
            recipient.user_ids.length === 0 ||
            !state.user_settings.send_private_typing_notifications
        ) {
            return undefined;
        }
        return {type: "direct", user_ids: recipient.user_ids.toSorted((a, b) => a - b)};
    }
    if (!state.user_settings.send_stream_typing_notifications) {
        return undefined;
    }
    const channel =
        recipient.channel_id === undefined ? undefined : state.channels[recipient.channel_id];
    if (channel === undefined || !can_post_messages_in_channel(state, channel)) {
        return undefined;
    }
    if (recipient.topic === "" && !can_use_empty_topic(state, channel)) {
        return undefined;
    }
    return {type: "stream", stream_id: channel.stream_id, topic: recipient.topic};
}

function same_typing_recipient(a: TypingRecipient, b: TypingRecipient): boolean {
    if (a.type === "direct" && b.type === "direct") {
        return (
            a.user_ids.length === b.user_ids.length &&
            a.user_ids.every((id, i) => id === b.user_ids[i])
        );
    }
    if (a.type === "stream" && b.type === "stream") {
        return a.stream_id === b.stream_id && lower_same(a.topic, b.topic);
    }
    return false;
}

export type TypingWorker = {
    now: () => number;
    notify: (to: TypingRecipient, op: "start" | "stop") => void;
    set_timeout: (callback: () => void, milliseconds: number) => number;
    clear_timeout: (timer: number) => void;
};

export type TypingStatus = {
    // Called on each change to the compose box's text, with the
    // current recipient, or undefined to stop.
    update: (
        to: TypingRecipient | undefined,
        periods: {started_wait: number; stopped_wait: number},
    ) => void;
};

// As Zulip's typing_status.update.
export function create_typing_status(worker: TypingWorker): TypingStatus {
    let current: {to: TypingRecipient; next_start_time: number; idle_timer: number} | undefined;

    function stop(): void {
        if (current !== undefined) {
            worker.clear_timeout(current.idle_timer);
            worker.notify(current.to, "stop");
            current = undefined;
        }
    }

    return {
        update(to, periods) {
            if (
                current !== undefined &&
                to !== undefined &&
                same_typing_recipient(to, current.to)
            ) {
                const now = worker.now();
                if (now > current.next_start_time) {
                    worker.notify(current.to, "start");
                    current.next_start_time = now + periods.started_wait;
                }
                worker.clear_timeout(current.idle_timer);
                current.idle_timer = worker.set_timeout(stop, periods.stopped_wait);
                return;
            }
            stop();
            if (to === undefined) {
                return;
            }
            worker.notify(to, "start");
            current = {
                to,
                next_start_time: worker.now() + periods.started_wait,
                idle_timer: worker.set_timeout(stop, periods.stopped_wait),
            };
        },
    };
}
