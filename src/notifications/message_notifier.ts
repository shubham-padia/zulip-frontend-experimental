// Notifies about received messages, as zulip/zulip's
// message_notifications.received_messages and process_notification
// do (Apache-2.0).

import {avatar_url} from "../message_feed/message_row.tsx";
import type {Narrow} from "../narrow_url.ts";
import {message_matches_narrow} from "../state/narrow_filter.ts";
import type {AppState, Message} from "../state/types.ts";

import type {DesktopNotifications} from "./desktop_notifications.ts";
import {
    message_is_notifiable,
    notification_body,
    notification_key,
    notification_title,
    should_send_audible_notification,
    should_send_desktop_notification,
} from "./message_notifications.ts";

// The view that the user looks at marks a new message as read within
// this time, if it shows there and the view marks messages as read.
export const READ_IN_VIEW_MS = 1000;

export type MessageNotifier = {
    // Notifies about the messages with these ids, if they should.
    received: (message_ids: number[]) => void;
    dispose: () => void;
};

export function create_message_notifier(options: {
    state: AppState;
    desktop: DesktopNotifications;
    // The view the user sees, if it shows messages.
    current_narrow: () => Narrow | undefined;
    // Whether the user is looking at the app.
    is_focused: () => boolean;
    play_sound: () => void;
    // Opens the message's conversation, at the message.
    open_message: (message: Message) => void;
}): MessageNotifier {
    const {state, desktop} = options;
    // As the web app's notification_sent: a message notifies once,
    // however often it is edited.
    const notified = new Set<number>();
    const timers = new Set<ReturnType<typeof setTimeout>>();

    // The web app does not notify about a message that is read
    // already. The view marks a new message as read a moment after it
    // comes, unless the user has scrolled up, has a dialog open or
    // turned that off, so only waiting tells.
    function may_be_read_in_view(message: Message): boolean {
        const narrow = options.current_narrow();
        return (
            options.is_focused() &&
            narrow !== undefined &&
            message_matches_narrow(message, narrow, state)
        );
    }

    function show_desktop_notification(message: Message): void {
        const key = notification_key(state, message);
        const message_count = desktop.message_count(key) + 1;
        desktop.show({
            key,
            title: notification_title(state, message, message_count),
            options: {
                icon: avatar_url(message, state.users[message.sender_id]),
                body: notification_body(state, message),
                tag: String(message.id),
            },
            message_id: message.id,
            message_count,
            on_click() {
                options.open_message(message);
            },
        });
    }

    // The message, if it may notify.
    function notifiable(message_id: number): Message | undefined {
        const message = state.messages[message_id];
        return message !== undefined &&
            !notified.has(message_id) &&
            message_is_notifiable(state, message) &&
            state.unread_message_ids[message_id] === true
            ? message
            : undefined;
    }

    function notify(message: Message): void {
        notified.add(message.id);
        if (should_send_desktop_notification(state, message)) {
            show_desktop_notification(message);
        }
        if (should_send_audible_notification(state, message)) {
            options.play_sound();
        }
    }

    return {
        received(message_ids) {
            for (const message_id of message_ids) {
                const message = notifiable(message_id);
                if (message === undefined) {
                    continue;
                }
                if (!may_be_read_in_view(message)) {
                    notify(message);
                    continue;
                }
                const timer = setTimeout(() => {
                    timers.delete(timer);
                    const unread_message = notifiable(message_id);
                    if (unread_message !== undefined) {
                        notify(unread_message);
                    }
                }, READ_IN_VIEW_MS);
                timers.add(timer);
            }
        },
        dispose() {
            for (const timer of timers) {
                clearTimeout(timer);
            }
            timers.clear();
        },
    };
}
