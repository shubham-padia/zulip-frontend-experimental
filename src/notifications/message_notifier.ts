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

export type MessageNotifier = {
    // Notifies about the messages with these ids, if they should.
    received: (message_ids: number[]) => void;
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

    // The web app does not notify about a message that is read
    // already, which it marks as soon as it shows in the focused
    // window. This client marks it a moment later, so check
    // whether it shows instead.
    function is_seen(message: Message): boolean {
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

    return {
        received(message_ids) {
            for (const message_id of message_ids) {
                const message = state.messages[message_id];
                if (
                    message === undefined ||
                    notified.has(message_id) ||
                    !message_is_notifiable(state, message) ||
                    state.unread_message_ids[message_id] !== true ||
                    is_seen(message)
                ) {
                    continue;
                }
                notified.add(message_id);
                if (should_send_desktop_notification(state, message)) {
                    show_desktop_notification(message);
                }
                if (should_send_audible_notification(state, message)) {
                    options.play_sound();
                }
            }
        },
    };
}
