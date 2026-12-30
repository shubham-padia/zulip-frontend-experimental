import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import type {Narrow} from "../narrow_url.ts";

import {NewMessagesLabel} from "./new_messages_tag.tsx";
import {ScrollToDateButton} from "./scroll_to_date_button.tsx";
import "./date_divider.css";

// The date where the feed starts and where the day changes, below the
// conversation's header.
export function DateDivider(props: {
    timestamp: number;
    year_changed: boolean;
    now: Date;
    narrow: Narrow;
    // Set where the message below is also the first new one.
    new_message_count?: number | undefined;
}): JSX.Element {
    return (
        <div
            class={[
                "date-divider",
                {"date-divider-new-messages": props.new_message_count !== undefined},
            ]}
            role="listitem"
        >
            <ScrollToDateButton
                class="date-divider-button"
                timestamp={props.timestamp}
                year_changed={props.year_changed}
                now={props.now}
                narrow={props.narrow}
            />
            <Show when={props.new_message_count}>
                {(count) => <NewMessagesLabel count={count()} />}
            </Show>
        </div>
    );
}
