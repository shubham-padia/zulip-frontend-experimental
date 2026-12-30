// Keeps an error while a view is drawn or updated to that view. Without
// it, Solid stops updating the whole app, which then looks alive but
// ignores every click. Errors in event handlers, and in what only an
// effect reads, are not caught here, but stop nothing either.

import "../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {Errored, Show, createEffect, createSignal, onSettled, untrack} from "solid-js";

import {Button} from "../controls/button.tsx";
import {reload_in_place} from "../first_loading_screen.ts";
import {$t} from "../i18n.ts";
import {TriangleAlertIcon} from "../icons.tsx";
import {$t_jsx} from "../t_jsx.tsx";

import {CenteredPageButtons} from "./centered_page.tsx";
import {ErrorPage} from "./error_page.tsx";

function BrokenView(props: {title_is_heading: boolean; on_retry: () => void}): JSX.Element {
    return (
        <ErrorPage
            icon={TriangleAlertIcon}
            is_alert
            title={$t({defaultMessage: "An unknown error occurred."})}
            title_is_heading={props.title_is_heading}
            description={$t_jsx(
                {
                    defaultMessage:
                        "If this message does not go away, try <z-link>reloading</z-link> the page.",
                },
                {
                    "z-link": (content) => (
                        <a href="" class="text-link text-link-strong" onClick={reload_in_place}>
                            {content}
                        </a>
                    ),
                },
            )}
        >
            <CenteredPageButtons>
                <Button
                    variant="secondary"
                    onClick={() => {
                        props.on_retry();
                    }}
                >
                    {$t({defaultMessage: "Retry"})}
                </Button>
            </CenteredPageButtons>
        </ErrorPage>
    );
}

function CaughtError(props: {error: unknown; on_caught: () => void}): JSX.Element {
    onSettled(() => {
        // To the browser's console, as any error that nothing catches.
        reportError(untrack(() => props.error));
        props.on_caught();
    });
    return null;
}

export function ViewErrorBoundary(props: {
    // Which view it is. Going to another one tries again.
    view_key: string;
    // When the view brings its own title, which is gone with it.
    title_is_heading?: boolean;
    children: JSX.Element;
}): JSX.Element {
    // Errored keeps the broken view, with its hotkeys and timers, and does
    // not tell of its next error. So the view is removed instead, and
    // drawn anew to try again.
    const [is_broken, set_is_broken] = createSignal(false);
    createEffect(
        () => props.view_key,
        () => {
            set_is_broken(false);
        },
    );
    return (
        <Show
            when={!is_broken()}
            fallback={
                <BrokenView
                    title_is_heading={props.title_is_heading === true}
                    on_retry={() => {
                        set_is_broken(false);
                    }}
                />
            }
        >
            <Errored
                fallback={(error) => (
                    <CaughtError
                        error={error()}
                        on_caught={() => {
                            set_is_broken(true);
                        }}
                    />
                )}
            >
                {props.children}
            </Errored>
        </Show>
    );
}
