import type {JSX} from "@solidjs/web";
import {createMemo} from "solid-js";

import {format_recipient_date} from "./time_format.ts";
import "./date_divider.css";

// The date where the day changes inside a recipient block, as in
// Zulip's single_message.hbs.
export function DateDivider(props: {
    timestamp: number;
    year_changed: boolean;
    now: Date;
}): JSX.Element {
    const date = createMemo(() =>
        format_recipient_date(props.timestamp, props.now, props.year_changed),
    );
    return (
        <div class="date-divider" role="listitem">
            <span class="date-divider-text" data-tooltip={date().title}>
                {date().text}
            </span>
        </div>
    );
}
