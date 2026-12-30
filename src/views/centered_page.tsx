// What stands in the middle of a view that has nothing else to show: a
// picture, a title, more about it, and the way on.

import "./centered_page.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

export function CenteredPage(props: {
    // An EmptyStateIcon, or a picture as large.
    picture: JSX.Element;
    title: JSX.Element;
    // Where the view has no other title.
    title_is_heading?: boolean | undefined;
    // Whether it takes the place of what the user already sees, so that
    // screen readers tell of it at once.
    is_alert?: boolean | undefined;
    // Facts right below the title.
    details?: JSX.Element;
    description?: JSX.Element;
    // A CenteredPageSteps or a CenteredPageButtons.
    children?: JSX.Element;
}): JSX.Element {
    return (
        <div class="centered-page">
            <div class="centered-page-content">
                {props.picture}
                <div
                    class="centered-page-text"
                    role={props.is_alert === true ? "alert" : undefined}
                >
                    <Show
                        when={props.title_is_heading}
                        fallback={<p class="centered-page-title">{props.title}</p>}
                    >
                        <h1 class="centered-page-title">{props.title}</h1>
                    </Show>
                    {props.details}
                    <Show when={props.description}>
                        {(description) => <p class="centered-page-description">{description()}</p>}
                    </Show>
                </div>
                {props.children}
            </div>
        </div>
    );
}

// Rows from next_steps.tsx.
export function CenteredPageSteps(props: {children: JSX.Element}): JSX.Element {
    return <div class="centered-page-steps">{props.children}</div>;
}

export function CenteredPageButtons(props: {
    // One below the other, for those with long labels.
    stacked?: boolean;
    children: JSX.Element;
}): JSX.Element {
    return (
        <div
            class={[
                "centered-page-buttons",
                {"centered-page-buttons-stacked": props.stacked === true},
            ]}
        >
            {props.children}
        </div>
    );
}
