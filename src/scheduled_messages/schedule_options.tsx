// The compose send menu's "Schedule message" page, as zulip/zulip's
// schedule_message_popover.hbs and compose_send_menu_popover.ts
// (Apache-2.0): today's, tomorrow's and Monday's preset times, and a
// custom time, which the web app picks with flatpickr.

import "../controls/field.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, createUniqueId, untrack} from "solid-js";

import {SendMenuItem} from "../compose/send_menu_item.tsx";
import {Button} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {format_iso_date, two_digits} from "../dates.ts";
import {$t} from "../i18n.ts";
import {MinusIcon, PlusIcon} from "../icons.tsx";
import {PopoverMenuSeparator} from "../popovers/popover.tsx";

import type {SendLaterOption} from "./scheduled_messages_data.ts";
import {MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS} from "./scheduled_messages_data.ts";

// A time chosen to schedule a message at, in seconds since the
// epoch. below_minimum says the user picked a time sooner than the
// server allows, so it was moved to the soonest time it does, which
// the success banner then explains.
export type ScheduleChoice = {timestamp: number; below_minimum: boolean};

// A local time as a datetime-local input's value, such as
// "2026-12-01T16:00".
export function datetime_local_value(date: Date): string {
    return `${format_iso_date(date)}T${two_digits(date.getHours())}:${two_digits(date.getMinutes())}`;
}

// The time a custom time input names, no sooner than the server
// allows, or undefined when it names none.
export function custom_time_choice(value: string, now: Date): ScheduleChoice | undefined {
    const time = new Date(value).getTime();
    if (value === "" || Number.isNaN(time)) {
        return undefined;
    }
    const minimum = Math.ceil(now.getTime() / 1000) + MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS;
    const timestamp = Math.floor(time / 1000);
    return timestamp < minimum
        ? {timestamp: minimum, below_minimum: true}
        : {timestamp, below_minimum: false};
}

// The preset times, a group each, then "Custom time". Items carry
// role="menuitem" for the menu's arrow keys.
export function ScheduleOptions(props: {
    options: SendLaterOption[][];
    on_choose: (choice: ScheduleChoice) => void;
    on_custom_time: () => void;
}): JSX.Element {
    return (
        <>
            <div class="compose-send-menu-header">{$t({defaultMessage: "Schedule message"})}</div>
            <For each={props.options}>
                {(group) => (
                    <>
                        <PopoverMenuSeparator />
                        <For each={group}>
                            {(option) => (
                                <SendMenuItem
                                    send_later_option={option.key}
                                    on_choose={() => {
                                        props.on_choose({
                                            timestamp: option.timestamp,
                                            below_minimum: false,
                                        });
                                    }}
                                >
                                    {option.text}
                                </SendMenuItem>
                            )}
                        </For>
                    </>
                )}
            </For>
            <PopoverMenuSeparator />
            <SendMenuItem send_later_option="custom" keep_open on_choose={props.on_custom_time}>
                {$t({defaultMessage: "Custom time"})}
            </SendMenuItem>
        </>
    );
}

const STEP_MINUTES = 30;

// The custom time picker: a local date and time, from 5 minutes
// ahead, starting an hour ahead, as the web app's flatpickr.
export function CustomTimeForm(props: {
    now: Date;
    on_choose: (choice: ScheduleChoice) => void;
    reader_times: ((time: () => Date) => JSX.Element) | undefined;
    input_ref: (element: HTMLInputElement) => void;
}): JSX.Element {
    const input_id = createUniqueId();
    // Untracked: the time stays put once the form shows.
    const [value, set_value] = createSignal(
        untrack(() => datetime_local_value(new Date(props.now.getTime() + 60 * 60 * 1000))),
    );
    const minimum = (): string =>
        datetime_local_value(
            new Date(props.now.getTime() + MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS * 1000),
        );
    const choice = (): ScheduleChoice | undefined => custom_time_choice(value(), new Date());
    const move = (minutes: number): void => {
        const time = new Date(value());
        time.setMinutes(time.getMinutes() + minutes);
        set_value(datetime_local_value(time));
    };
    return (
        <form
            class="compose-send-menu-custom-time"
            onSubmit={(event) => {
                event.preventDefault();
                event.stopPropagation();
                const chosen = choice();
                if (chosen !== undefined) {
                    props.on_choose(chosen);
                }
            }}
        >
            <label class="compose-send-menu-header" for={input_id}>
                {$t({defaultMessage: "Custom time"})}
            </label>
            <div class="compose-send-menu-time">
                <IconButton
                    label={$t({defaultMessage: "Half an hour earlier"})}
                    icon={MinusIcon}
                    disabled={value() === ""}
                    onClick={() => {
                        move(-STEP_MINUTES);
                    }}
                />
                <input
                    ref={props.input_ref}
                    id={input_id}
                    class="field-input"
                    type="datetime-local"
                    value={value()}
                    min={minimum()}
                    onInput={(event) => {
                        set_value(event.currentTarget.value);
                    }}
                />
                <IconButton
                    label={$t({defaultMessage: "Half an hour later"})}
                    icon={PlusIcon}
                    disabled={value() === ""}
                    onClick={() => {
                        move(STEP_MINUTES);
                    }}
                />
            </div>
            <Show when={choice()?.below_minimum === true}>
                <p class="compose-send-menu-minor">
                    {$t(
                        {
                            defaultMessage:
                                "Messages must be scheduled at least {minimum_scheduled_message_delay_minutes} minutes in the future.",
                        },
                        {
                            minimum_scheduled_message_delay_minutes:
                                MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS / 60,
                        },
                    )}
                </p>
            </Show>
            <Show when={choice()}>
                {(chosen) => props.reader_times?.(() => new Date(chosen().timestamp * 1000))}
            </Show>
            <Button
                type="submit"
                variant="primary"
                size="small"
                class="compose-send-menu-schedule-button"
                disabled={choice() === undefined}
            >
                {$t({defaultMessage: "Schedule message"})}
            </Button>
        </form>
    );
}
