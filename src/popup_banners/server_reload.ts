// Reloads the state once the user is idle, after the server was
// upgraded, as zulip/zulip's web/src/reload.ts reloads the page.
// The reload happens in place, without a page load, so the compose
// box keeps what the user typed.

import {createEffect} from "solid-js";

import {compose_controller} from "../compose/compose_state.ts";
import {use_app} from "../state/app_context.ts";
import type {ReloadScheduler} from "../state/reload_scheduler.ts";
import {schedule_reload} from "../state/reload_scheduler.ts";

// The events that show the user is active, as in reload.ts.
const ACTIVITY_EVENTS = [
    "focus",
    "keydown",
    "mousedown",
    "mousemove",
    "touchmove",
    "touchstart",
    "wheel",
] as const;

export function use_server_reload(): void {
    const {state, connection} = use_app();
    const compose = compose_controller(state);
    let scheduler: ReloadScheduler | undefined;
    createEffect(
        () => connection.reload_pending(),
        (pending) => {
            if (!pending) {
                return undefined;
            }
            const pending_reload = schedule_reload({
                composing: compose.is_open(),
                reload: connection.reload,
                random: Math.random,
            });
            scheduler = pending_reload;
            const note_activity = (): void => {
                pending_reload.note_activity();
            };
            for (const type of ACTIVITY_EVENTS) {
                window.addEventListener(type, note_activity, {passive: true});
            }
            return () => {
                pending_reload.stop();
                scheduler = undefined;
                for (const type of ACTIVITY_EVENTS) {
                    window.removeEventListener(type, note_activity);
                }
            };
        },
    );
    createEffect(
        () => compose.snapshot().open,
        (open) => {
            scheduler?.note_composing(open);
        },
        {defer: true},
    );
}
