import type {JSX} from "@solidjs/web";
import {createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import {is_popover_open_from, toggle_popover} from "../popovers/popover_state.ts";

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
    let button: HTMLButtonElement | undefined;
    return (
        <button
            ref={(element) => {
                button = element;
            }}
            type="button"
            class={props.class}
            data-tooltip={$t({defaultMessage: "Scroll to date"})}
            data-tooltip-note={date().title}
            aria-haspopup="menu"
            aria-expanded={is_popover_open_from(button) ? "true" : "false"}
            onClick={(event) => {
                toggle_popover({
                    kind: "scroll_to_time",
                    narrow: props.narrow,
                    timestamp: props.timestamp,
                    anchor: event.currentTarget,
                    placement: "bottom-end",
                });
            }}
        >
            {date().text}
        </button>
    );
}
