import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import {is_message_being_edited} from "../state/typing.ts";
import "./message_editing_indicator.css";

// Three blinking dots under a message that another user is editing,
// as Zulip's editing_notifications.hbs, in the style of Frosted's
// typing line.
export function MessageEditingIndicator(props: {message_id: number}): JSX.Element {
    const {state} = use_app();
    return (
        <Show when={is_message_being_edited(state, props.message_id)}>
            <div
                class="message-editing-indicator"
                role="img"
                aria-label={$t({defaultMessage: "This message is being edited."})}
                title={$t({defaultMessage: "This message is being edited."})}
            >
                <span class="message-editing-indicator-dot" />
                <span class="message-editing-indicator-dot" />
                <span class="message-editing-indicator-dot" />
            </div>
        </Show>
    );
}
