// For actions that show their result at once, or when the server's
// event arrives, such as muting a topic from its menu. Nothing on
// the screen waits for them, so a short notice says why one failed;
// what they changed goes back to what the server has.

import {error_text} from "../api/error_text.ts";
import type {AppState} from "../state/types.ts";

import {hotkey_feedback} from "./hotkey_feedback.ts";

// Whether the action was done.
export async function report_failure(state: AppState, action: Promise<unknown>): Promise<boolean> {
    try {
        await action;
        return true;
    } catch (error) {
        // The app stops its requests when the session ends.
        if (!(error instanceof DOMException && error.name === "AbortError")) {
            hotkey_feedback(state).show({kind: "failed", text: error_text(error)});
        }
        return false;
    }
}
