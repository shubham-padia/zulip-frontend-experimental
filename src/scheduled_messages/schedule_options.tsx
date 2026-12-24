// The compose send menu's "Schedule message" page, as zulip/zulip's
// schedule_message_popover.hbs and compose_send_menu_popover.ts
// (Apache-2.0): today's, tomorrow's and Monday's preset times, and a
// custom time.

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {SendMenuItem} from "../compose/send_menu_item.tsx";
import {DateTimePicker} from "../controls/date_time_picker.tsx";
import {$t} from "../i18n.ts";
import {PopoverMenuSeparator} from "../popovers/popover.tsx";

import type {SendLaterOption} from "./scheduled_messages_data.ts";
import {MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS} from "./scheduled_messages_data.ts";

// A time chosen to schedule a message at, in seconds since the
// epoch. below_minimum says the user picked a time sooner than the
// server allows, so it was moved to the soonest time it does, which
// the success banner then explains.
export type ScheduleChoice = {timestamp: number; below_minimum: boolean};

// A time that the user picked, no sooner than the server allows.
export function custom_time_choice(time: Date, now: Date): ScheduleChoice {
    const minimum = Math.ceil(now.getTime() / 1000) + MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS;
    const timestamp = Math.floor(time.getTime() / 1000);
    return timestamp < minimum
        ? {timestamp: minimum, below_minimum: true}
        : {timestamp, below_minimum: false};
}

// Where the picker for a custom time starts, as the web app's.
export function initial_custom_time(now: Date): Date {
    return new Date(now.getTime() + 60 * 60 * 1000);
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

export function CustomTimeForm(props: {
    now: Date;
    twenty_four_hour_time: boolean;
    on_choose: (choice: ScheduleChoice) => void;
    reader_times: ((time: () => Date) => JSX.Element) | undefined;
}): JSX.Element {
    return (
        <>
            <div class="compose-send-menu-header">{$t({defaultMessage: "Custom time"})}</div>
            <DateTimePicker
                initial={initial_custom_time(props.now)}
                after={props.now}
                twenty_four_hour_time={props.twenty_four_hour_time}
                submit_label={$t({defaultMessage: "Schedule"})}
                on_choose={(time) => {
                    props.on_choose(custom_time_choice(time, new Date()));
                }}
                details={(time) => (
                    <>
                        <Show when={custom_time_choice(time(), props.now).below_minimum}>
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
                        {props.reader_times?.(time)}
                    </>
                )}
            />
        </>
    );
}
