import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import "./new_messages_line.css";

// The line above the first message that is new to the user. Where a
// new day starts too, DateDivider draws both on one line.
export function NewMessagesLine(): JSX.Element {
    return (
        <div class="new-messages-line" role="listitem">
            <NewMessagesLabel />
        </div>
    );
}

export function NewMessagesLabel(): JSX.Element {
    return <span class="new-messages-label">{$t({defaultMessage: "New"})}</span>;
}
