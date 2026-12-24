// How far something is whose length is known, such as an upload: a ring
// that closes, and a check once it is done.

import "./progress_ring.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {CheckIcon} from "../icons.tsx";

export function ProgressRing(props: {
    // What is on its way, for screen readers.
    label: string;
    // From 0 to 1.
    progress: number;
    done: boolean;
}): JSX.Element {
    return (
        <span
            class={["progress-ring", {"progress-ring-done": props.done}]}
            role="progressbar"
            aria-label={props.label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(props.progress * 100)}
        >
            <Show when={!props.done} fallback={<CheckIcon class="progress-ring-check" />}>
                <svg class="progress-ring-circles" viewBox="0 0 20 20" aria-hidden="true">
                    <circle class="progress-ring-track" cx="10" cy="10" r="8" />
                    <circle
                        class="progress-ring-value"
                        cx="10"
                        cy="10"
                        r="8"
                        pathLength="100"
                        stroke-dasharray={`${props.progress * 100} 100`}
                    />
                </svg>
            </Show>
        </span>
    );
}
