// Shows desktop notifications and plays the notification sound for
// the messages the session receives, while the logged-in app shows.

import {type Accessor, createEffect, createSignal, onSettled} from "solid-js";

import {message_hash} from "../message_link.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";

import type {NotificationApi} from "./desktop_notifications.ts";
import {create_desktop_notifications} from "./desktop_notifications.ts";
import {create_message_notifier} from "./message_notifier.ts";
import type {NotificationSound} from "./notification_sound.ts";
import {create_notification_sound} from "./notification_sound.ts";

// Must be called in a reactive owner, which stops the notifications
// when disposed.
export function use_message_notifications(options: {
    narrow: Accessor<Narrow | undefined>;
    // The browser's Notification API, if it has one.
    api: NotificationApi | undefined;
    // For tests.
    sound?: NotificationSound;
}): void {
    const {state, on_received_messages} = use_app();
    // Counts changes to the notifications shown, so that the effect
    // below reads their messages again.
    const [changes, set_changes] = createSignal(0);
    const desktop = create_desktop_notifications(options.api, () => {
        set_changes((count) => count + 1);
    });
    const sound = options.sound ?? create_notification_sound();
    createEffect(
        () => state.user_settings.notification_sound,
        (name) => {
            sound.set_sound(name);
        },
    );
    const notifier = create_message_notifier({
        state,
        desktop,
        current_narrow: options.narrow,
        is_focused: () => document.hasFocus(),
        play_sound() {
            void sound.play();
        },
        open_message(message) {
            // As the web app's narrow_to_message_near, which also
            // works when the message was deleted since.
            window.location.hash = message_hash(message, make_narrow_url_context(state));
        },
    });

    // As the web app's unread_ops, a message that is read, here or
    // in another client, closes its notification.
    createEffect(
        () => {
            changes();
            return desktop.message_ids().filter((id) => state.unread_message_ids[id] !== true);
        },
        (read_ids) => {
            if (read_ids.length > 0) {
                desktop.close_messages((id) => read_ids.includes(id));
            }
        },
    );

    onSettled(() => {
        const stop_listening = on_received_messages((message_ids) => {
            notifier.received(message_ids);
        });
        // The user is back, so the notifications have done their job.
        const on_focus = (): void => {
            desktop.close_all();
        };
        window.addEventListener("focus", on_focus);
        return () => {
            stop_listening();
            window.removeEventListener("focus", on_focus);
            notifier.dispose();
            desktop.close_all();
        };
    });
}
