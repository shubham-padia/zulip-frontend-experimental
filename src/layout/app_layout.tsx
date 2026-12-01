import "./app_layout.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, createUniqueId, onSettled} from "solid-js";

import {ComposeBox} from "../compose/compose_box.tsx";
import {$t} from "../i18n.ts";
import {LeftSidebar} from "../left_sidebar/left_sidebar.tsx";
import {MessageFeed} from "../message_feed/message_feed.tsx";
import {create_narrow_route} from "../routing/narrow_route.ts";
import {use_app} from "../state/app_context.ts";

import {narrow_document_title} from "./narrow_title.tsx";
import {Navbar} from "./navbar.tsx";

// The logged-in app: the navbar on top, the left sidebar, and the
// message sheet with the compose box below it.
export function AppLayout(): JSX.Element {
    const {state} = use_app();
    const route = create_narrow_route(state);
    const narrow = createMemo(() => {
        const current = route();
        return current.kind === "narrow" ? current.narrow : undefined;
    });
    const left_sidebar_id = createUniqueId();
    createEffect(
        () => narrow_document_title(narrow(), state),
        (title) => {
            const previous_title = document.title;
            document.title = title;
            return () => {
                document.title = previous_title;
            };
        },
    );

    // On narrow screens the left sidebar is an overlay, closed until
    // the navbar button opens it.
    const [left_sidebar_open, set_left_sidebar_open] = createSignal(false);
    let left_sidebar_element: HTMLElement | undefined;
    let toggle_button: HTMLButtonElement | undefined;
    createEffect(
        () => route(),
        () => {
            set_left_sidebar_open(false);
        },
        {defer: true},
    );
    // Opening the overlay moves focus into it, and closing it
    // returns focus to the button that opened it.
    createEffect(
        () => left_sidebar_open(),
        (open, was_open) => {
            if (open) {
                left_sidebar_element?.focus();
            } else if (was_open === true) {
                toggle_button?.focus();
            }
        },
    );
    onSettled(() => {
        const on_keydown = (event: KeyboardEvent): void => {
            // Esc closes the overlay first, before the compose box.
            if (event.key === "Escape" && left_sidebar_open()) {
                event.preventDefault();
                set_left_sidebar_open(false);
            }
        };
        document.addEventListener("keydown", on_keydown);
        return () => {
            document.removeEventListener("keydown", on_keydown);
        };
    });

    return (
        <div class="app-layout">
            <Navbar
                narrow={narrow()}
                left_sidebar_open={left_sidebar_open()}
                left_sidebar_id={left_sidebar_id}
                toggle_button_ref={(element) => {
                    toggle_button = element;
                }}
                on_toggle_left_sidebar={() => {
                    set_left_sidebar_open((open) => !open);
                }}
            />
            <div class="app-body">
                <Show when={left_sidebar_open()}>
                    <div
                        class="left-sidebar-backdrop"
                        onClick={() => {
                            set_left_sidebar_open(false);
                        }}
                    />
                </Show>
                <nav
                    ref={(element) => {
                        left_sidebar_element = element;
                    }}
                    id={left_sidebar_id}
                    tabindex="-1"
                    class={["app-left-column", {"app-left-column-open": left_sidebar_open()}]}
                    aria-label={$t({defaultMessage: "Channels and topics"})}
                >
                    <LeftSidebar narrow={narrow()} />
                </nav>
                <main class="app-main-column">
                    <Show
                        when={narrow()}
                        fallback={
                            <div class="message-sheet">
                                <div class="unsupported-view">
                                    <p class="unsupported-view-message">
                                        {$t({defaultMessage: "This view is not available yet."})}
                                    </p>
                                    <a class="unsupported-view-link" href="#feed">
                                        {$t({defaultMessage: "Go to combined feed"})}
                                    </a>
                                </div>
                            </div>
                        }
                    >
                        {(current_narrow) => (
                            <>
                                <div class="message-sheet">
                                    <MessageFeed narrow={current_narrow()} />
                                </div>
                                <div class="compose-area">
                                    <ComposeBox narrow={current_narrow()} />
                                </div>
                            </>
                        )}
                    </Show>
                </main>
            </div>
        </div>
    );
}
