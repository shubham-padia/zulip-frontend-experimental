// A short note at the bottom of the screen, as the Frosted look's
// toast: that a link was copied, or that an action failed. It goes
// away after a few seconds, or when a new note replaces it.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {ToastRegion} from "../controls/toast.tsx";

import type {MessageActions} from "./message_actions.ts";

export function MessageNotice(props: {message_actions: MessageActions}): JSX.Element {
    return (
        <ToastRegion>
            <Show when={props.message_actions.notice()} keyed>
                {(notice) => (
                    <div class="toast message-notice">
                        <span class="toast-text">{notice.text}</span>
                    </div>
                )}
            </Show>
        </ToastRegion>
    );
}
