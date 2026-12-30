// What a view shows when it has nothing to list: what is missing, why,
// and what the user could do next, each step as a row.

import "./empty_state.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import type {IconComponent} from "../icons.tsx";

import {CenteredPage, CenteredPageSteps} from "./centered_page.tsx";

export function EmptyStateIcon(props: {icon: JSX.Element}): JSX.Element {
    return <span class="empty-state-icon-tile">{props.icon}</span>;
}

export function EmptyState(props: {
    // Of the view, or of what the user looks for in it.
    icon: IconComponent;
    title: JSX.Element;
    description?: JSX.Element;
    // What to do next: rows from next_steps.tsx, or a button to try
    // again what failed.
    children?: JSX.Element;
}): JSX.Element {
    return (
        <CenteredPage
            picture={<EmptyStateIcon icon={<props.icon class="app-icon" />} />}
            title={props.title}
            description={props.description}
        >
            <Show when={props.children}>
                {(steps) => <CenteredPageSteps>{steps()}</CenteredPageSteps>}
            </Show>
        </CenteredPage>
    );
}

// A list without rows, or without any that match its filter, within a
// page that shows more than the list.
export function EmptyList(props: {icon?: JSX.Element; children: JSX.Element}): JSX.Element {
    return (
        <div class="empty-list">
            <Show when={props.icon}>{(icon) => <EmptyStateIcon icon={icon()} />}</Show>
            <p class="empty-list-text">{props.children}</p>
        </div>
    );
}
