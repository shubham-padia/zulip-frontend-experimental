// A short note at the bottom of the screen, as the Frosted look's
// toast: that a link was copied, or that an action failed. It goes
// away after a few seconds, or when a new note replaces it.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createEffect, createSignal} from "solid-js";

import type {MessageActions} from "./message_actions.ts";

const NOTICE_DURATION_MS = 3500;

export function MessageNotice(props: {message_actions: MessageActions}): JSX.Element {
    const [shown, set_shown] = createSignal<{id: number; text: string} | undefined>(undefined);
    createEffect(
        () => props.message_actions.notice(),
        (notice) => {
            set_shown(notice);
            if (notice === undefined) {
                return undefined;
            }
            const timer = setTimeout(() => {
                set_shown(undefined);
            }, NOTICE_DURATION_MS);
            return () => {
                clearTimeout(timer);
            };
        },
    );
    return (
        <Portal>
            <div class="message-notice-region" role="status" aria-live="polite">
                <Show when={shown()} keyed>
                    {(notice) => <div class="message-notice">{notice.text}</div>}
                </Show>
            </div>
        </Portal>
    );
}
