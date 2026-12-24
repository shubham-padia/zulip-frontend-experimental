// What a view shows when it has nothing to list: what is missing, why,
// and what the user could do next, each step as a row.

import "./empty_state.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

export function EmptyStateIcon(props: {
    icon: JSX.Element;
    // A gray tile, for a place that waits for a choice, rather than one
    // that has nothing to show.
    quiet?: boolean | undefined;
}): JSX.Element {
    return (
        <span
            class={["empty-state-icon-tile", {"empty-state-icon-tile-quiet": props.quiet === true}]}
        >
            {props.icon}
        </span>
    );
}

export function EmptyState(props: {
    // Above the title, such as the people of a conversation.
    picture?: JSX.Element;
    title: JSX.Element;
    // Where the view has no other title.
    title_is_heading?: boolean;
    description?: JSX.Element;
    // What to do next: rows from next_steps.tsx, or a button to try
    // again what failed.
    children?: JSX.Element;
}): JSX.Element {
    return (
        <div class="empty-state">
            {props.picture}
            <Show
                when={props.title_is_heading}
                fallback={<p class="empty-state-title">{props.title}</p>}
            >
                <h1 class="empty-state-title">{props.title}</h1>
            </Show>
            <Show when={props.description}>
                {(description) => <p class="empty-state-description">{description()}</p>}
            </Show>
            <Show when={props.children}>
                {(steps) => <div class="empty-state-steps">{steps()}</div>}
            </Show>
        </div>
    );
}
