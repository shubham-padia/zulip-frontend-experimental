import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import "./message_editing_indicator.css";

// Three blinking dots in the edited notice's place while another
// user edits the message, as Zulip's editing_notifications.hbs, in
// the style of Frosted's typing line.
export function MessageEditingIndicator(): JSX.Element {
    return (
        <span
            class="message-editing-indicator"
            role="img"
            aria-label={$t({defaultMessage: "This message is being edited."})}
            data-tooltip={$t({defaultMessage: "This message is being edited."})}
        >
            <span class="message-editing-indicator-dot" />
            <span class="message-editing-indicator-dot" />
            <span class="message-editing-indicator-dot" />
        </span>
    );
}
