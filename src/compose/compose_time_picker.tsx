// The compose box's "Add global time" tool, as zulip/zulip's
// time_pick handler in compose_setup.ts and its flatpickr.ts
// (Apache-2.0): it opens a picker with a date and a time, starting at
// the current hour, and Confirm inserts the chosen moment as
// <time:...> syntax, which every reader sees in their own time zone.

import "./compose_time_picker.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {DateTimePicker} from "../controls/date_time_picker.tsx";
import {format_iso_date, two_digits} from "../dates.ts";
import {$t} from "../i18n.ts";
import {ClockIcon} from "../icons.tsx";
import {Popover} from "../popovers/popover.tsx";
import {time_zone_with_utc_offset} from "../rendered_markdown/postprocess_content.ts";

import type {ComposeTool} from "./compose_tool.ts";

export function get_current_time_to_hour(now: Date): Date {
    const time = new Date(now);
    time.setMinutes(0, 0, 0);
    return time;
}

// As date-fns's formatISO, which the web app uses: local time with
// its offset from UTC, such as "2026-12-01T19:00:00+05:30", or "Z"
// for UTC itself.
export function format_iso_with_offset(time: Date): string {
    const offset = -time.getTimezoneOffset();
    let zone = "Z";
    if (offset !== 0) {
        const sign = offset > 0 ? "+" : "-";
        const absolute = Math.abs(offset);
        zone = `${sign}${two_digits(Math.floor(absolute / 60))}:${two_digits(absolute % 60)}`;
    }
    const clock = [time.getHours(), time.getMinutes(), time.getSeconds()]
        .map((part) => two_digits(part))
        .join(":");
    return `${format_iso_date(time)}T${clock}${zone}`;
}

// The syntax that the button inserts, with a space after it, as the
// web app's.
export function global_time_syntax(time: Date): string {
    return `<time:${format_iso_with_offset(time)}> `;
}

export function TimePickerPopover(props: {
    anchor: HTMLElement;
    // Starts at this moment.
    initial: Date;
    twenty_four_hour_time: boolean;
    on_close: () => void;
    // Called once the popover is closed, with the time's syntax.
    on_pick: (syntax: string) => void;
}): JSX.Element {
    return (
        // Out of the toolbar, whose arrow keys move between its
        // buttons, and of the typeahead's container.
        <Portal>
            <Popover
                anchor={props.anchor}
                placement="bottom-start"
                label={$t({defaultMessage: "Add global time"})}
                role="dialog"
                class="compose-time-picker"
                on_close={() => {
                    props.on_close();
                }}
            >
                <DateTimePicker
                    initial={props.initial}
                    twenty_four_hour_time={props.twenty_four_hour_time}
                    submit_label={$t({defaultMessage: "Confirm"})}
                    on_choose={(time) => {
                        const {on_pick} = props;
                        props.on_close();
                        on_pick(global_time_syntax(time));
                    }}
                    details={(time) => (
                        <p class="compose-time-picker-zone">{time_zone_with_utc_offset(time())}</p>
                    )}
                />
            </Popover>
        </Portal>
    );
}

export function create_time_tool(options: {
    twenty_four_hour_time: () => boolean;
    insert_inline: (syntax: string) => void;
    // For tests; the current time otherwise.
    now?: () => Date;
}): ComposeTool {
    const [anchor, set_anchor] = createSignal<HTMLElement | undefined>(undefined);
    const close = (): void => {
        set_anchor(undefined);
    };
    return {
        class: "compose-time-item",
        label: {defaultMessage: "Add global time"},
        word: {defaultMessage: "Time"},
        icon: ClockIcon,
        note: () =>
            $t({
                defaultMessage: "Everyone sees global times in their own time zone.",
            }),
        use: set_anchor,
        close,
        view: () => (
            <Show when={anchor()}>
                {(current) => (
                    <TimePickerPopover
                        anchor={current()}
                        initial={get_current_time_to_hour(options.now?.() ?? new Date())}
                        twenty_four_hour_time={options.twenty_four_hour_time()}
                        on_close={close}
                        on_pick={options.insert_inline}
                    />
                )}
            </Show>
        ),
    };
}
