// The part of the sheet with the open conversation, which may be beside
// the Inbox.

import type {JSX} from "@solidjs/web";
import {createEffect} from "solid-js";

import {announce} from "../a11y/live_announcer.tsx";
import {$t} from "../i18n.ts";

export function ConversationPane(props: {
    beside_inbox: boolean;
    // The name of the open conversation, if any.
    name: string | undefined;
    children: JSX.Element;
}): JSX.Element {
    let pane: HTMLDivElement | undefined;

    // The tab's title and the address stay the Inbox's, so nothing else
    // tells screen readers what opened. Tab goes on from here too, not
    // through the rest of the list.
    createEffect(
        () => (props.beside_inbox ? props.name : undefined),
        (name) => {
            if (name === undefined) {
                return;
            }
            announce(name);
            // After the list scrolls to the row that opened, which in
            // Chrome makes Tab start there.
            queueMicrotask(() => {
                if (document.activeElement === document.body) {
                    pane?.focus({preventScroll: true});
                    pane?.blur();
                }
            });
        },
    );

    return (
        <div
            ref={(element) => {
                pane = element;
            }}
            class="message-sheet"
            role={props.beside_inbox ? "region" : undefined}
            aria-label={
                props.beside_inbox
                    ? (props.name ?? $t({defaultMessage: "Conversation"}))
                    : undefined
            }
            tabindex={props.beside_inbox ? -1 : undefined}
        >
            {props.children}
        </div>
    );
}
