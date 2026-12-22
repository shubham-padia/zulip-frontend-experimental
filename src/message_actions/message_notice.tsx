// A short note at the bottom of the screen, as the Frosted look's
// toast: that a link was copied, or that an action failed. It goes
// away after a few seconds, or when a new note replaces it.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show} from "solid-js";

import type {MessageActions} from "./message_actions.ts";

export function MessageNotice(props: {message_actions: MessageActions}): JSX.Element {
    return (
        <Portal>
            <div class="message-notice-region" role="status" aria-live="polite">
                <Show when={props.message_actions.notice()} keyed>
                    {(notice) => <div class="message-notice">{notice.text}</div>}
                </Show>
            </div>
        </Portal>
    );
}
