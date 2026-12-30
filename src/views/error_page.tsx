// What stands in place of a view that cannot show what the user came
// for, such as behind a link that leads nowhere: an icon, what
// happened, and the way on, in the middle of the free space. A view
// that merely has nothing to list is an EmptyState.

import "./error_page.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import type {IconComponent} from "../icons.tsx";

import {EmptyStateIcon} from "./empty_state.tsx";

export function ErrorPage(props: {
    icon: IconComponent;
    title: JSX.Element;
    // Where the view has no other title.
    title_is_heading?: boolean;
    // Whether it takes the place of what the user already sees, so that
    // screen readers tell of it at once.
    is_alert?: boolean;
    description?: JSX.Element;
    // Rows from next_steps.tsx, or an ErrorPageButtons.
    children?: JSX.Element;
}): JSX.Element {
    return (
        <div class="error-page">
            <div class="error-page-content">
                <EmptyStateIcon icon={<props.icon class="app-icon" />} quiet />
                <div class="error-page-text" role={props.is_alert === true ? "alert" : undefined}>
                    <Show
                        when={props.title_is_heading}
                        fallback={<p class="error-page-title">{props.title}</p>}
                    >
                        <h1 class="error-page-title">{props.title}</h1>
                    </Show>
                    <Show when={props.description}>
                        {(description) => <p class="error-page-description">{description()}</p>}
                    </Show>
                </div>
                {props.children}
            </div>
        </div>
    );
}

export function ErrorPageSteps(props: {children: JSX.Element}): JSX.Element {
    return <div class="error-page-steps">{props.children}</div>;
}

export function ErrorPageButtons(props: {children: JSX.Element}): JSX.Element {
    return <div class="error-page-buttons">{props.children}</div>;
}
