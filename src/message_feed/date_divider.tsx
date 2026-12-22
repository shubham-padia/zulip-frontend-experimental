import type {JSX} from "@solidjs/web";

import type {Narrow} from "../narrow_url.ts";

import {ScrollToDateButton} from "./scroll_to_date_button.tsx";
import "./date_divider.css";

// The date where the day changes inside a recipient block, as in
// Zulip's single_message.hbs.
export function DateDivider(props: {
    timestamp: number;
    year_changed: boolean;
    now: Date;
    narrow: Narrow;
}): JSX.Element {
    return (
        <div class="date-divider" role="listitem">
            <ScrollToDateButton
                class="date-divider-button"
                timestamp={props.timestamp}
                year_changed={props.year_changed}
                now={props.now}
                narrow={props.narrow}
            />
        </div>
    );
}
