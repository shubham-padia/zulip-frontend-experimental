// The short notice shown when a keyboard shortcut has nothing to do,
// or an action was done only in part, as Zulip's feedback_widget: a
// title and a line of text, which go away after a few seconds. It
// also shows the progress of a long action. A new notice replaces the
// one before it.

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import type {AppState} from "../state/types.ts";

// How long a notice shows, as the web app's.
const FEEDBACK_DURATION_MS = 4000;
// And at least, after the pointer leaves it.
const FEEDBACK_DURATION_AFTER_HOVER_MS = 2000;

export type HotkeyFeedback = {
    // Whether it worked. Undefined for what is neither.
    kind?: "done" | "failed";
    title?: string;
    // A function where the text has a link.
    text: string | (() => JSX.Element);
    // An action is still running, so the notice stays, with a
    // spinner, until another replaces it.
    in_progress?: boolean;
    // A button, such as to undo what the shortcut did.
    action?: {label: string; run: () => void};
    // A second one.
    other_action?: {label: string; run: () => void};
    // The next notice does not replace this one, which waits behind it
    // for the rest of its time, as only its button undoes something.
    waits?: boolean;
    duration_ms?: number;
};

export type HotkeyFeedbackController = {
    // Reactive. The newest notice.
    current: Accessor<HotkeyFeedback | undefined>;
    // Reactive. With those that wait behind it, the newest last.
    all: Accessor<readonly HotkeyFeedback[]>;
    show: (feedback: HotkeyFeedback) => void;
    // Takes one notice away, or else all but those that wait.
    hide: (feedback?: HotkeyFeedback) => void;
    // Keeps the notices while the pointer or the focus is on one.
    hold: () => void;
    release: () => void;
};

function create_hotkey_feedback(): HotkeyFeedbackController {
    const [all, set_all] = createSignal<readonly HotkeyFeedback[]>([]);
    // When each notice goes, except those in progress.
    const ends = new Map<HotkeyFeedback, number>();
    const timers = new Map<HotkeyFeedback, ReturnType<typeof setTimeout>>();
    let is_held = false;

    function remove(is_removed: (feedback: HotkeyFeedback) => boolean): void {
        for (const [feedback, timer] of timers) {
            if (is_removed(feedback)) {
                clearTimeout(timer);
                timers.delete(feedback);
                ends.delete(feedback);
            }
        }
        set_all((shown) => shown.filter((feedback) => !is_removed(feedback)));
    }

    function resume(): void {
        is_held = false;
        for (const [feedback, end] of ends) {
            hide_after(
                feedback,
                Math.max(end - performance.now(), FEEDBACK_DURATION_AFTER_HOVER_MS),
            );
        }
    }

    function hide_after(feedback: HotkeyFeedback, duration_ms: number): void {
        clearTimeout(timers.get(feedback));
        ends.set(feedback, performance.now() + duration_ms);
        timers.set(
            feedback,
            setTimeout(() => {
                remove((other) => other === feedback);
            }, duration_ms),
        );
    }

    return {
        current: () => all().at(-1),
        all,
        show(feedback) {
            remove((other) => other.waits !== true);
            set_all((shown) => [...shown, feedback]);
            if (feedback.in_progress !== true) {
                hide_after(feedback, feedback.duration_ms ?? FEEDBACK_DURATION_MS);
            }
        },
        hold() {
            is_held = true;
            for (const timer of timers.values()) {
                clearTimeout(timer);
            }
        },
        release: resume,
        hide(feedback) {
            remove((other) => (feedback === undefined ? other.waits !== true : other === feedback));
            // The browser does not say that the pointer left a notice
            // that is gone, and the others must not stay forever.
            if (is_held) {
                resume();
            }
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
