// The short notice shown when a keyboard shortcut has nothing to do,
// or an action was done only in part, as Zulip's feedback_widget: a
// title and a line of text, which go away after a few seconds. It
// also shows the progress of a long action. One app shows one notice
// at a time.

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import type {AppState} from "../state/types.ts";

// How long a notice shows, as the web app's.
const FEEDBACK_DURATION_MS = 4000;
// And at least, after the pointer leaves it.
const FEEDBACK_DURATION_AFTER_HOVER_MS = 2000;

export type HotkeyFeedback = {
    title?: string;
    // A function where the text has a link.
    text: string | (() => JSX.Element);
    // An action is still running, so the notice stays, with a
    // spinner, until another replaces it.
    in_progress?: boolean;
    // A button, such as to undo what the shortcut did.
    action?: {label: string; run: () => void};
    // Longer than usual, for what the user did not expect.
    duration_ms?: number;
};

export type HotkeyFeedbackController = {
    // Reactive.
    current: Accessor<HotkeyFeedback | undefined>;
    show: (feedback: HotkeyFeedback) => void;
    hide: () => void;
    // Keeps the notice while the pointer is on it.
    hold: () => void;
    release: () => void;
};

function create_hotkey_feedback(): HotkeyFeedbackController {
    const [current, set_current] = createSignal<HotkeyFeedback | undefined>(undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let in_progress = false;
    let hide_at = 0;
    function hide_after(duration_ms: number): void {
        clearTimeout(timer);
        hide_at = performance.now() + duration_ms;
        timer = setTimeout(() => {
            set_current(undefined);
        }, duration_ms);
    }
    return {
        current,
        show(feedback) {
            clearTimeout(timer);
            set_current(feedback);
            in_progress = feedback.in_progress === true;
            if (!in_progress) {
                hide_after(feedback.duration_ms ?? FEEDBACK_DURATION_MS);
            }
        },
        hold() {
            clearTimeout(timer);
        },
        release() {
            if (!in_progress) {
                hide_after(Math.max(hide_at - performance.now(), FEEDBACK_DURATION_AFTER_HOVER_MS));
            }
        },
        hide() {
            clearTimeout(timer);
            set_current(undefined);
        },
    };
}

const feedback_by_state = new WeakMap<AppState, HotkeyFeedbackController>();

export function hotkey_feedback(state: AppState): HotkeyFeedbackController {
    let feedback = feedback_by_state.get(state);
    if (feedback === undefined) {
        feedback = create_hotkey_feedback();
        feedback_by_state.set(state, feedback);
    }
    return feedback;
}
