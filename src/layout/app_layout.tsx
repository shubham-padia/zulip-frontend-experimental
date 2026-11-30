import "./app_layout.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, createUniqueId, onSettled} from "solid-js";

import {ComposeBox} from "../compose/compose_box.tsx";
import {$t} from "../i18n.ts";
import {LeftSidebar} from "../left_sidebar/left_sidebar.tsx";
import {MessageFeed} from "../message_feed/message_feed.tsx";
import type {Narrow} from "../narrow_url.ts";
import {create_narrow_route} from "../routing/narrow_route.ts";
import {use_app} from "../state/app_context.ts";

import {Navbar} from "./navbar.tsx";

const combined_feed: Narrow = {kind: "combined_feed"};

// The logged-in app: the navbar on top, the left sidebar, and the
// message sheet with the feed and the compose box.
export function AppLayout(): JSX.Element {
    const {state} = use_app();
    const route = create_narrow_route(state);
    const narrow = createMemo(() => {
        const current = route();
        return current.kind === "narrow" ? current.narrow : undefined;
    });
    const left_sidebar_id = createUniqueId();

    // On narrow screens the left sidebar is an overlay, closed until
    // the navbar button opens it.
    const [left_sidebar_open, set_left_sidebar_open] = createSignal(false);
    createEffect(
        () => route(),
        () => {
            set_left_sidebar_open(false);
        },
        {defer: true},
    );
    onSettled(() => {
        const on_keydown = (event: KeyboardEvent): void => {
            if (event.key === "Escape") {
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
                    id={left_sidebar_id}
                    class={["app-left-column", {"app-left-column-open": left_sidebar_open()}]}
                    aria-label={$t({defaultMessage: "Channels and topics"})}
                >
                    {/* The sidebar needs a narrow, so an unsupported
                        view shows it as for the combined feed. */}
                    <LeftSidebar narrow={narrow() ?? combined_feed} />
                </nav>
                <main class="app-main-column">
                    <div class="message-sheet">
                        <Show
                            when={narrow()}
                            fallback={
                                <div class="unsupported-view">
                                    <p class="unsupported-view-message">
                                        {$t({defaultMessage: "This view is not available yet."})}
                                    </p>
                                    <a class="unsupported-view-link" href="#feed">
                                        {$t({defaultMessage: "Go to combined feed"})}
                                    </a>
                                </div>
                            }
                        >
                            {(current_narrow) => (
                                <>
                                    <div class="message-feed-area">
                                        <MessageFeed narrow={current_narrow()} />
                                    </div>
                                    <div class="compose-area">
                                        <ComposeBox narrow={current_narrow()} />
                                    </div>
                                </>
                            )}
                        </Show>
                    </div>
                </main>
            </div>
        </div>
    );
}
