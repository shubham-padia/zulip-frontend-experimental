import type {JSX} from "@solidjs/web";
import {createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import {PopoverButton} from "../popovers/popover_button.tsx";

import {format_recipient_date} from "./time_format.ts";

// A date in the feed, which opens the "Scroll to" popover, as Zulip's
// recipient_row_date and the dates between messages.
export function ScrollToDateButton(props: {
    class: string;
    timestamp: number;
    year_changed: boolean;
    now: Date;
    narrow: Narrow;
}): JSX.Element {
    const date = createMemo(() =>
        format_recipient_date(props.timestamp, props.now, props.year_changed),
    );
    return (
        <PopoverButton
            popover={{
                kind: "scroll_to_time",
                narrow: props.narrow,
                timestamp: props.timestamp,
                placement: "bottom-end",
            }}
            class={props.class}
            tooltip={$t({defaultMessage: "Scroll to date"})}
            tooltip_note={date().title}
        >
            {date().text}
        </PopoverButton>
    );
}
