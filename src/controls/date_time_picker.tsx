// A form for a day and a time, in place of the web app's flatpickr:
// a month to pick the day from, a line to type or step the time, and
// a foot that says both in words, so that a wrong week is noticed.

import "./stepper.css";
import "./date_time_picker.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Show,
    createMemo,
    createSignal,
    createUniqueId,
    flush,
    onSettled,
    untrack,
} from "solid-js";

import {format_iso_date, is_same_day, time_format_options} from "../dates.ts";
import {$t, intl} from "../i18n.ts";
import {ChevronLeftIcon, ChevronRightIcon, MinusIcon, PlusIcon} from "../icons.tsx";
import {reading_order_key} from "../layout/page_direction.ts";

import {Button} from "./button.tsx";
import {IconButton} from "./icon_button.tsx";
import {format_time_text, parse_time_text} from "./time_text.ts";

const STEP_MINUTES = 15;

function add_days(day: Date, count: number): Date {
    return new Date(day.getFullYear(), day.getMonth(), day.getDate() + count);
}

// The same day of another month, or that month's last.
function add_months(day: Date, count: number): Date {
    const last_day = new Date(day.getFullYear(), day.getMonth() + count + 1, 0).getDate();
    return new Date(day.getFullYear(), day.getMonth() + count, Math.min(day.getDate(), last_day));
}

function start_of_month(day: Date): Date {
    return new Date(day.getFullYear(), day.getMonth(), 1);
}

// Monday is 0.
function weekday(day: Date): number {
    return (day.getDay() + 6) % 7;
}

function days_of_month(month: Date): Date[] {
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return Array.from({length: count}, (_, index) => add_days(month, index));
}

// The day that a key press moves to, as in other calendars.
function day_after_key(day: Date, key: string): Date | undefined {
    switch (reading_order_key(key)) {
        case "ArrowLeft":
            return add_days(day, -1);
        case "ArrowRight":
            return add_days(day, 1);
        case "ArrowUp":
            return add_days(day, -7);
        case "ArrowDown":
            return add_days(day, 7);
        case "Home":
            return add_days(day, -weekday(day));
        case "End":
            return add_days(day, 6 - weekday(day));
        case "PageUp":
            return add_months(day, -1);
        case "PageDown":
            return add_months(day, 1);
        default:
            return undefined;
    }
}

export function DateTimePicker(props: {
    // Starts at this moment.
    initial: Date;
    // Where only a later moment than this can be chosen.
    after?: Date;
    twenty_four_hour_time: boolean;
    submit_label: string;
    // What the button says instead while a time is chosen, such as "Send
    // Friday, 2:30 PM". The foot then needs no words for the time, and
    // has the field to type it in their place.
    submit_label_at?: ((time: Date) => string) | undefined;
    on_choose: (time: Date) => void;
    // More about the chosen moment, above the foot.
    details?: ((time: () => Date) => JSX.Element) | undefined;
}): JSX.Element {
    // Only the start: the user's choice takes over from it.
    const initial = untrack(() => props.initial);
    const time_text_of = (time: Date): string =>
        format_time_text(time, props.twenty_four_hour_time);
    const [day, set_day] = createSignal(add_days(initial, 0));
    const [time_text, set_time_text] = createSignal(untrack(() => time_text_of(initial)));
    const [month, set_month] = createSignal(() => start_of_month(day()), {
        // Another day of the same month keeps the buttons, one of which
        // has the focus.
        equals: (a, b) => a.getTime() === b.getTime(),
    });
    const month_id = createUniqueId();
    const time_id = createUniqueId();
    const foot_id = createUniqueId();
    let days_element: HTMLDivElement | undefined;
    let end_element: HTMLDivElement | undefined;

    const chosen = createMemo((): Date | undefined => {
        const time = parse_time_text(time_text(), props.twenty_four_hour_time);
        return (
            time &&
            new Date(
                day().getFullYear(),
                day().getMonth(),
                day().getDate(),
                time.hours,
                time.minutes,
            )
        );
    });
    const is_too_early = (time: Date): boolean => props.after !== undefined && time <= props.after;
    const is_past_day = (date: Date): boolean =>
        props.after !== undefined && date < add_days(props.after, 0);
    const can_choose = (): boolean => {
        const time = chosen();
        return time !== undefined && !is_too_early(time);
    };
    // The day that Tab leads to.
    const tab_stop = (): Date | undefined =>
        start_of_month(day()).getTime() === month().getTime()
            ? day()
            : days_of_month(month()).find((date) => !is_past_day(date));

    // The chosen moment in words, or what is wrong with it.
    function foot_text(): string {
        const time = chosen();
        if (time === undefined) {
            return $t({defaultMessage: "Enter a time, such as 14:30."});
        }
        if (is_too_early(time)) {
            return $t({defaultMessage: "{time} has passed"}, {time: time_text_of(time)});
        }
        return intl.formatDate(time, {
            ...time_format_options(props.twenty_four_hour_time),
            weekday: "short",
            day: "numeric",
            month: "short",
            ...(time.getFullYear() !== new Date().getFullYear() && {year: "numeric"}),
        });
    }

    const tab_stop_element = (): HTMLElement | null | undefined =>
        days_element?.querySelector<HTMLElement>(":scope [tabindex='0']");

    // In a short sheet, the end of the picker covers part of the days.
    function show_day(): void {
        const element = tab_stop_element();
        if (element && end_element) {
            element.style.scrollMarginBlockEnd = `${end_element.offsetHeight}px`;
            // The unit tests' jsdom has no scrollIntoView.
            element.scrollIntoView?.({block: "nearest"});
        }
    }

    function focus_day(): void {
        tab_stop_element()?.focus({preventScroll: true});
        show_day();
    }

    function on_days_keydown(event: KeyboardEvent & {target: Element}): void {
        const from = event.target.closest<HTMLElement>("[data-day]")?.dataset["day"];
        if (from === undefined || event.altKey || event.ctrlKey || event.metaKey) {
            return;
        }
        const next = day_after_key(new Date(`${from}T00:00`), event.key);
        if (next === undefined) {
            return;
        }
        event.preventDefault();
        // Not to a menu around it, whose items the same keys move
        // between.
        event.stopPropagation();
        set_day(is_past_day(next) ? add_days(props.after ?? next, 0) : next);
        flush();
        focus_day();
    }

    // To the next quarter of an hour, or the one before.
    function step_time(direction: 1 | -1): void {
        const time = chosen();
        if (time !== undefined) {
            const steps = time.getMinutes() / STEP_MINUTES;
            const minutes =
                (direction === 1 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1) * STEP_MINUTES;
            let next = new Date(time);
            next.setMinutes(minutes);
            if (direction === -1 && next > time) {
                // The clocks skip the time before this one, and setMinutes
                // goes past the gap instead of in front of it.
                next = new Date(time.getTime() + (minutes - time.getMinutes()) * 60_000);
            }
            set_day(add_days(next, 0));
            set_time_text(time_text_of(next));
        }
    }

    const submit_says_when = (): boolean => props.submit_label_at !== undefined;
    function submit_label(): string {
        const time = chosen();
        return time !== undefined && !is_too_early(time) && props.submit_label_at !== undefined
            ? props.submit_label_at(time)
            : props.submit_label;
    }

    const foot_status = (): JSX.Element => (
        <span
            id={foot_id}
            class={{
                "date-time-picker-error": !can_choose(),
                // The button says it, but not to a screen reader when it
                // changes.
                "visually-hidden": submit_says_when() && can_choose(),
            }}
            role="status"
        >
            {foot_text()}
        </span>
    );
    const details = (): JSX.Element => (
        <Show when={can_choose() ? chosen() : undefined}>{(time) => props.details?.(time)}</Show>
    );
    const time_controls = (): JSX.Element => (
        <div class="date-time-picker-time">
            <label for={time_id} class={{"visually-hidden": submit_says_when()}}>
                {$t({defaultMessage: "Time"})}
            </label>
            <div class="stepper">
                <IconButton
                    class="stepper-button"
                    label={$t({defaultMessage: "Quarter of an hour earlier"})}
                    icon={MinusIcon}
                    disabled={chosen() === undefined}
                    onClick={() => {
                        step_time(-1);
                    }}
                />
                <input
                    id={time_id}
                    class="stepper-field date-time-picker-time-input"
                    type="text"
                    autocomplete="off"
                    spellcheck="false"
                    value={time_text()}
                    aria-invalid={can_choose() ? undefined : "true"}
                    aria-describedby={foot_id}
                    onFocus={(event) => {
                        event.currentTarget.select();
                    }}
                    onInput={(event) => {
                        set_time_text(event.currentTarget.value);
                    }}
                    onChange={() => {
                        const time = chosen();
                        if (time !== undefined) {
                            set_time_text(time_text_of(time));
                        }
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                            event.preventDefault();
                            step_time(event.key === "ArrowUp" ? 1 : -1);
                        }
                    }}
                />
                <IconButton
                    class="stepper-button"
                    label={$t({defaultMessage: "Quarter of an hour later"})}
                    icon={PlusIcon}
                    disabled={chosen() === undefined}
                    onClick={() => {
                        step_time(1);
                    }}
                />
            </div>
        </div>
    );

    onSettled(() => {
        // After the popover takes focus for itself.
        queueMicrotask(focus_day);
        // The sheet around the picker is what gets shorter, not an element
        // of its own that it could observe.
        // eslint-disable-next-line unicorn/prefer-observer-apis
        window.addEventListener("resize", show_day);
        return () => {
            window.removeEventListener("resize", show_day);
        };
    });

    return (
        <form
            class="date-time-picker"
            onSubmit={(event) => {
                event.preventDefault();
                event.stopPropagation();
                const time = chosen();
                if (time !== undefined && !is_too_early(time)) {
                    props.on_choose(time);
                }
            }}
        >
            <div class="date-time-picker-month">
                <span id={month_id} class="date-time-picker-month-name" aria-live="polite">
                    {intl.formatDate(month(), {month: "long", year: "numeric"})}
                </span>
                <IconButton
                    label={$t({defaultMessage: "Previous month"})}
                    icon={ChevronLeftIcon}
                    disabled={is_past_day(add_days(month(), -1))}
                    onClick={() => {
                        set_month(add_months(month(), -1));
                    }}
                />
                <IconButton
                    label={$t({defaultMessage: "Next month"})}
                    icon={ChevronRightIcon}
                    onClick={() => {
                        set_month(add_months(month(), 1));
                    }}
                />
            </div>
            <div
                ref={(element) => {
                    days_element = element;
                }}
                class="date-time-picker-days"
                role="group"
                aria-labelledby={month_id}
                onKeyDown={on_days_keydown}
            >
                {/* 2024 began on a Monday. */}
                <For each={days_of_month(new Date(2024, 0, 1)).slice(0, 7)}>
                    {(date) => (
                        <span class="date-time-picker-weekday" aria-hidden="true">
                            {intl.formatDate(date, {weekday: "short"})}
                        </span>
                    )}
                </For>
                <For each={days_of_month(month())}>
                    {(date, index) => (
                        <button
                            type="button"
                            class="date-time-picker-day"
                            style={
                                index() === 0
                                    ? {"grid-column-start": String(weekday(date) + 1)}
                                    : undefined
                            }
                            data-day={format_iso_date(date)}
                            aria-label={intl.formatDate(date, {
                                weekday: "long",
                                day: "numeric",
                                month: "long",
                                year: "numeric",
                            })}
                            aria-pressed={is_same_day(date, day()) ? "true" : "false"}
                            aria-current={is_same_day(date, new Date()) ? "date" : undefined}
                            tabindex={date.getTime() === tab_stop()?.getTime() ? 0 : -1}
                            disabled={is_past_day(date)}
                            onClick={() => {
                                set_day(date);
                            }}
                        >
                            {intl.formatNumber(date.getDate())}
                        </button>
                    )}
                </For>
            </div>
            <Show when={submit_says_when()}>{details()}</Show>
            <div
                ref={(element) => {
                    end_element = element;
                }}
                class="date-time-picker-end"
            >
                <Show when={submit_says_when()} fallback={time_controls()}>
                    {foot_status()}
                </Show>
                <Show when={!submit_says_when()}>{details()}</Show>
                <div
                    class={[
                        "date-time-picker-foot",
                        {"date-time-picker-foot-with-time": submit_says_when()},
                    ]}
                >
                    <Show when={submit_says_when()} fallback={foot_status()}>
                        {time_controls()}
                    </Show>
                    <Button
                        type="submit"
                        variant="primary"
                        size="small"
                        class="date-time-picker-submit"
                        disabled={!can_choose()}
                    >
                        {submit_label()}
                    </Button>
                </div>
            </div>
        </form>
    );
}
