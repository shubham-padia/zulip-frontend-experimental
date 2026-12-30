import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import "./new_messages_tag.css";

// Above the first message that is new to the user, at the top of the
// bar beside the unread ones. Where a new day starts too, the
// label is on that line.
export function NewMessagesTag(props: {count: number}): JSX.Element {
    return (
        <div class="new-messages-tag" role="listitem">
            <NewMessagesLabel count={props.count} />
        </div>
    );
}

export function NewMessagesLabel(props: {count: number}): JSX.Element {
    return (
        <span class="new-messages-label">
            <bdi>
                {$t(
                    {defaultMessage: "{count, plural, one {# new} other {# new}}"},
                    {count: props.count},
                )}
            </bdi>
        </span>
    );
}
