// The compose box's "Add global time" button, as zulip/zulip's
// time_pick handler in compose_setup.ts and its flatpickr.ts
// (Apache-2.0): it opens a picker with a date and a time, starting at
// the current hour, and Confirm inserts the chosen moment as
// <time:...> syntax, which every reader sees in their own time zone.
// The hour shows in 24-hour or 12-hour time as the user's
// twenty_four_hour_time setting says, as flatpickr's time_24hr, and
// a preview shows the time as the message will.

import "../controls/field.css";
import "./compose_time_picker.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {For, Show, createSignal, onSettled, untrack} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {ClockIcon} from "../icons.tsx";
import {Popover} from "../popovers/popover.tsx";
import {
    format_markdown_time,
    time_zone_with_utc_offset,
} from "../rendered_markdown/postprocess_content.ts";

function two_digits(value: number): string {
    return String(value).padStart(2, "0");
}

// As the web app's get_current_time_to_hour.
export function current_time_to_hour(now: Date): Date {
    const time = new Date(now);
    time.setMinutes(0, 0, 0);
    return time;
}

// The date field's value of a moment, in local time.
export function date_field_value(time: Date): string {
    return `${String(time.getFullYear()).padStart(4, "0")}-${two_digits(time.getMonth() + 1)}-${two_digits(time.getDate())}`;
}

// The local moment of a date field's value and an hour and minute,
// or undefined if the date is empty or invalid.
export function parse_fields(date: string, hours: number, minutes: number): Date | undefined {
    const match = /^(\d{4,})-(\d{2})-(\d{2})$/.exec(date);
    if (match === null) {
        return undefined;
    }
    const [year, month, day] = match.slice(1).map(Number);
    if (year === undefined || month === undefined || day === undefined) {
        return undefined;
    }
    const result = new Date(year, month - 1, day, hours, minutes);
    return result.getMonth() === month - 1 && result.getDate() === day ? result : undefined;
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
    return `${date_field_value(time)}T${clock}${zone}`;
}

// The syntax that the button inserts, with a space after it, as the
// web app's.
export function global_time_syntax(time: Date): string {
    return `<time:${format_iso_with_offset(time)}> `;
}

const hours_24 = Array.from({length: 24}, (_, hour) => hour);
const hours_12 = [12, ...Array.from({length: 11}, (_, index) => index + 1)];
const minutes_list = Array.from({length: 60}, (_, minute) => minute);

function TimePickerForm(props: {
    initial: Date;
    twenty_four_hour_time: boolean;
    on_confirm: (time: Date) => void;
}): JSX.Element {
    // Only the start: the user's choice takes over from it.
    const initial = untrack(() => props.initial);
    const [date, set_date] = createSignal(date_field_value(initial));
    const [hours, set_hours] = createSignal(initial.getHours());
    const [minutes, set_minutes] = createSignal(initial.getMinutes());
    const chosen = (): Date | undefined => parse_fields(date(), hours(), minutes());
    const is_pm = (): boolean => hours() >= 12;
    let date_input: HTMLInputElement | undefined;

    onSettled(() => {
        // After the popover takes focus for itself.
        queueMicrotask(() => {
            date_input?.focus({preventScroll: true});
        });
    });

    return (
        <form
            class="compose-time-picker-form"
            onSubmit={(event) => {
                event.preventDefault();
                const moment = chosen();
                if (moment !== undefined) {
                    props.on_confirm(moment);
                }
            }}
        >
            <label class="compose-time-picker-field">
                <span class="compose-time-picker-label">{$t({defaultMessage: "Date"})}</span>
                <input
                    ref={(element) => {
                        date_input = element;
                    }}
                    type="date"
                    class="field-input"
                    value={date()}
                    required
                    onInput={(event) => {
                        set_date(event.currentTarget.value);
                    }}
                />
            </label>
            <fieldset class="compose-time-picker-field compose-time-picker-time">
                <legend class="compose-time-picker-label">{$t({defaultMessage: "Time"})}</legend>
                <div class="compose-time-picker-clock">
                    <select
                        class="field-input compose-time-picker-hour"
                        aria-label={$t({defaultMessage: "Hour"})}
                        onChange={(event) => {
                            const value = Number(event.currentTarget.value);
                            set_hours(
                                props.twenty_four_hour_time
                                    ? value
                                    : (value % 12) + (is_pm() ? 12 : 0),
                            );
                        }}
                    >
                        <For each={props.twenty_four_hour_time ? hours_24 : hours_12}>
                            {(hour) => (
                                <option
                                    value={hour}
                                    selected={
                                        props.twenty_four_hour_time
                                            ? hour === hours()
                                            : hour % 12 === hours() % 12
                                    }
                                >
                                    {props.twenty_four_hour_time ? two_digits(hour) : hour}
                                </option>
                            )}
                        </For>
                    </select>
                    <span class="compose-time-picker-separator" aria-hidden="true">
                        :
                    </span>
                    <select
                        class="field-input compose-time-picker-minute"
                        aria-label={$t({defaultMessage: "Minute"})}
                        onChange={(event) => {
                            set_minutes(Number(event.currentTarget.value));
                        }}
                    >
                        <For each={minutes_list}>
                            {(minute) => (
                                <option value={minute} selected={minute === minutes()}>
                                    {two_digits(minute)}
                                </option>
                            )}
                        </For>
                    </select>
                    <Show when={!props.twenty_four_hour_time}>
                        <select
                            class="field-input compose-time-picker-period"
                            aria-label={$t({defaultMessage: "AM or PM"})}
                            onChange={(event) => {
                                set_hours(
                                    (hours() % 12) + (event.currentTarget.value === "pm" ? 12 : 0),
                                );
                            }}
                        >
                            <option value="am" selected={!is_pm()}>
                                {$t({defaultMessage: "AM"})}
                            </option>
                            <option value="pm" selected={is_pm()}>
                                {$t({defaultMessage: "PM"})}
                            </option>
                        </select>
                    </Show>
                </div>
            </fieldset>
            <Show when={chosen()}>
                {(moment) => (
                    <p class="compose-time-picker-preview" aria-live="polite">
                        <span class="compose-time-picker-preview-time">
                            {format_markdown_time(moment(), props.twenty_four_hour_time)}
                        </span>
                        <span class="compose-time-picker-preview-zone">
                            {time_zone_with_utc_offset(moment())}
                        </span>
                    </p>
                )}
            </Show>
            <Button
                type="submit"
                variant="primary"
                size="small"
                class="compose-time-picker-confirm"
                disabled={chosen() === undefined}
            >
                {$t({defaultMessage: "Confirm"})}
            </Button>
        </form>
    );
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
                <TimePickerForm
                    initial={props.initial}
                    twenty_four_hour_time={props.twenty_four_hour_time}
                    on_confirm={(time) => {
                        const {on_pick} = props;
                        props.on_close();
                        on_pick(global_time_syntax(time));
                    }}
                />
            </Popover>
        </Portal>
    );
}

export function ComposeTimeButton(props: {
    disabled: boolean;
    twenty_four_hour_time: boolean;
    on_insert: (syntax: string) => void;
    // For tests; the current time otherwise.
    now?: () => Date;
}): JSX.Element {
    const [anchor, set_anchor] = createSignal<HTMLButtonElement | undefined>(undefined);
    let button: HTMLButtonElement | undefined;

    return (
        <>
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class="compose-toolbar-button compose-time-button"
                aria-label={$t({defaultMessage: "Add global time"})}
                data-tooltip={$t({defaultMessage: "Add global time"})}
                data-tooltip-note={$t({
                    defaultMessage: "Everyone sees global times in their own time zone.",
                })}
                aria-haspopup="dialog"
                aria-expanded={anchor() === undefined ? "false" : "true"}
                disabled={props.disabled}
                onClick={() => {
                    set_anchor(anchor() === undefined ? button : undefined);
                }}
            >
                <ClockIcon class="compose-toolbar-icon" />
            </button>
            <Show when={anchor()}>
                {(current) => (
                    <TimePickerPopover
                        anchor={current()}
                        initial={current_time_to_hour(props.now?.() ?? new Date())}
                        twenty_four_hour_time={props.twenty_four_hour_time}
                        on_close={() => {
                            set_anchor(undefined);
                        }}
                        on_pick={props.on_insert}
                    />
                )}
            </Show>
        </>
    );
}
