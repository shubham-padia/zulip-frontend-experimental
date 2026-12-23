// Reports the current user's presence and fetches others', as
// zulip/zulip's web/src/activity.ts and activity_ui.ts (Apache-2.0).
// The user is active while this window has focus or they use it, and
// idle five minutes after they last did. Zulip's desktop app knows
// whether they use their computer at all, which counts instead.

import type {Account} from "../api/client.ts";
import {fetch_presences, send_presence_ping} from "../api/presence.ts";
import {get_electron_bridge} from "../desktop_app/electron_bridge.ts";

import {client_activity} from "./client_activity.ts";
import {set_presences} from "./presence.ts";
import type {AppState} from "./types.ts";

const idle_timeout_ms = 5 * 60 * 1000;

// What marks the user as active, as in activity.initialize and
// reload.ts.
export const activity_events = [
    "focus",
    "keydown",
    "mousedown",
    "mousemove",
    "touchmove",
    "touchstart",
    "wheel",
] as const;

// An input method's keys are activity too, but go no further than the
// window's capturing listeners (input_method_keys.ts).
export function captures_activity(type: (typeof activity_events)[number]): boolean {
    return type === "keydown";
}

export type ActivityOptions = {
    account: Account;
    state: AppState;
    update: (change: (draft: AppState) => void) => void;
    // Stops reporting when aborted.
    signal: AbortSignal;
};

export function start_activity(options: ActivityOptions): void {
    const {account, state, update, signal} = options;
    // A window opened in the background starts idle.
    const client = client_activity(state);
    client.is_active = document.hasFocus();
    // Counts a new page load as user input, as the web app does.
    let new_user_input = true;
    let idle_timer: ReturnType<typeof setTimeout> | undefined;
    let ping_timer: ReturnType<typeof setTimeout> | undefined;

    function mark_client_idle_later(): void {
        clearTimeout(idle_timer);
        idle_timer = setTimeout(() => {
            // Not sent at once: the next periodic request reports it,
            // since this is not urgent.
            client.is_active = false;
        }, idle_timeout_ms);
    }

    function active_status(): "active" | "idle" {
        const is_idle = get_electron_bridge()?.get_idle_on_system?.() ?? !client.is_active;
        return is_idle ? "idle" : "active";
    }

    // Failed requests are not retried; the next periodic request
    // reports the status again.
    async function report(fetch_others: boolean): Promise<void> {
        const params = {account, status: active_status(), new_user_input, signal};
        try {
            if (!fetch_others) {
                await send_presence_ping(params);
                new_user_input = false;
                return;
            }
            const response = await fetch_presences({
                ...params,
                last_update_id: state.presence_last_update_id,
            });
            new_user_input = false;
            update((draft) => {
                set_presences(
                    draft,
                    response.presences,
                    response.server_timestamp,
                    response.presence_last_update_id,
                );
            });
        } catch {
            // See above.
        }
    }

    function mark_client_active(): void {
        if (!client.is_active) {
            client.is_active = true;
            void report(false);
        }
        mark_client_idle_later();
    }

    function on_mousemove(): void {
        new_user_input = true;
    }

    // As util.call_function_periodically: each request schedules the
    // next, so that a computer waking from sleep does not send the
    // requests it missed all at once.
    function schedule_fetch(): void {
        ping_timer = setTimeout(() => {
            schedule_fetch();
            void report(true);
        }, state.realm.server_presence_ping_interval_seconds * 1000);
    }

    for (const type of activity_events) {
        window.addEventListener(type, mark_client_active, captures_activity(type));
    }
    document.addEventListener("mousemove", on_mousemove);
    signal.addEventListener(
        "abort",
        () => {
            clearTimeout(idle_timer);
            clearTimeout(ping_timer);
            for (const type of activity_events) {
                window.removeEventListener(type, mark_client_active, captures_activity(type));
            }
            document.removeEventListener("mousemove", on_mousemove);
        },
        {once: true},
    );

    if (client.is_active) {
        mark_client_idle_later();
    }
    schedule_fetch();
    // Register already gave others' presence; only report ours.
    void report(false);
}
