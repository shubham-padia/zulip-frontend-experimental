// What the app and Zulip's desktop app tell each other, as in
// zulip/zulip's web/src/desktop_integration.ts, narrow_title.ts and
// server_events_dispatch.js (Apache-2.0).

import {createEffect, onSettled} from "solid-js";

import {ApiError} from "../api/client.ts";
import {send_message} from "../api/messages.ts";
import {message_hash} from "../message_link.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {shared_unread_counts} from "../state/unread_counts.ts";

import {get_electron_bridge} from "./electron_bridge.ts";

// Must be called in a reactive owner, whose disposal ends it. Does
// nothing in a browser.
export function use_desktop_integration(): void {
    const bridge = get_electron_bridge();
    if (bridge === undefined) {
        return;
    }
    const {state, actions, account} = use_app();
    const {notifiable_count} = shared_unread_counts(state);

    // The desktop app shows the count on its icon, and beside the
    // organization.
    createEffect(notifiable_count, (count) => {
        bridge.send_event("total_unread_count", count);
    });
    // It reads the organization's name and icon by itself when it
    // starts, so only changes are news.
    createEffect(
        () => state.realm.realm_name,
        (realm_name) => {
            bridge.send_event("realm_name", realm_name);
        },
        {defer: true},
    );
    createEffect(
        () => state.realm.realm_icon_url,
        (realm_icon_url) => {
            bridge.send_event("realm_icon_url", realm_icon_url);
        },
        {defer: true},
    );

    // The user replied from a notification, without opening the app.
    async function on_reply(message_id: number, reply: string): Promise<void> {
        const message = state.messages[message_id];
        try {
            if (message === undefined) {
                throw new Error("The message is no longer loaded.");
            }
            await send_message({
                account,
                to:
                    message.type === "stream"
                        ? {type: "stream", stream_id: message.stream_id, topic: message.topic}
                        : {type: "private", user_ids: message.recipient_ids},
                content: reply,
            });
            window.location.hash = message_hash(message, make_narrow_url_context(state));
        } catch (error) {
            bridge?.send_event("send_notification_reply_message_failed", {
                message_id,
                content: reply,
                // Only plain data crosses over to the desktop app.
                error: {
                    message: error instanceof Error ? error.message : String(error),
                    ...(error instanceof ApiError && {code: error.code}),
                },
            });
        }
    }

    onSettled(() => {
        // The desktop app has no way to stop listening.
        let listening = true;
        bridge.on_event("logout", () => {
            if (listening) {
                actions.log_out();
            }
        });
        bridge.on_event("show-keyboard-shortcuts", () => {
            if (listening) {
                window.location.hash = "#keyboard-shortcuts";
            }
        });
        bridge.on_event("show-notification-settings", () => {
            if (listening) {
                window.location.hash = "#settings/notifications";
            }
        });
        bridge.set_send_notification_reply_message_supported?.(true);
        bridge.on_event("send_notification_reply_message", (message_id, reply) => {
            if (listening) {
                void on_reply(message_id, reply);
            }
        });
        return () => {
            listening = false;
        };
    });
}
