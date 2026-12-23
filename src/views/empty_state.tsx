// What a view shows when it has nothing to list, as the Frosted
// prototype's empty views: an icon on a tile, what is missing, and
// what to do about it.

import "./empty_state.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

export function EmptyStateIcon(props: {icon: JSX.Element}): JSX.Element {
    return <span class="empty-state-icon-tile">{props.icon}</span>;
}

export function EmptyState(props: {
    icon: JSX.Element;
    title: JSX.Element;
    // Where the view has no other title.
    title_is_heading?: boolean;
    description?: JSX.Element;
    // More below the description, such as a button.
    children?: JSX.Element;
}): JSX.Element {
    return (
        <div class="empty-state">
            <EmptyStateIcon icon={props.icon} />
            <Show
                when={props.title_is_heading}
                fallback={<p class="empty-state-title">{props.title}</p>}
            >
                <h1 class="empty-state-title">{props.title}</h1>
            </Show>
            <Show when={props.description}>
                {(description) => <p class="empty-state-description">{description()}</p>}
            </Show>
            {props.children}
        </div>
    );
}
