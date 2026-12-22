// The compose send menu's "Schedule message" page, as zulip/zulip's
// schedule_message_popover.hbs and compose_send_menu_popover.ts
// (Apache-2.0): today's, tomorrow's and Monday's preset times, and a
// custom time, which the web app picks with flatpickr.

import "../controls/field.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, createUniqueId, untrack} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";

import {
    MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS,
    type SendLaterOption,
} from "./scheduled_messages_data.ts";

// A time chosen to schedule a message at, in seconds since the
// epoch. below_minimum says the user picked a time sooner than the
// server allows, so it was moved to the soonest time it does, which
// the success banner then explains.
export type ScheduleChoice = {timestamp: number; below_minimum: boolean};

function pad(value: number): string {
    return String(value).padStart(2, "0");
}

// A local time as a datetime-local input's value, such as
// "2026-12-01T16:00".
export function datetime_local_value(date: Date): string {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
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
    const activate =
        (action: () => void) =>
        (event: KeyboardEvent): void => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.stopPropagation();
                action();
            }
        };
    return (
        <>
            <div class="compose-send-menu-header">{$t({defaultMessage: "Schedule message"})}</div>
            <For each={props.options}>
                {(group) => (
                    <>
                        <div class="compose-send-menu-separator" role="separator" />
                        <For each={group}>
                            {(option) => {
                                const choose = (): void => {
                                    props.on_choose({
                                        timestamp: option.timestamp,
                                        below_minimum: false,
                                    });
                                };
                                return (
                                    <div
                                        class="compose-send-menu-item compose-send-menu-link"
                                        role="menuitem"
                                        tabindex={-1}
                                        data-send-later-option={option.key}
                                        onClick={choose}
                                        onKeyDown={activate(choose)}
                                    >
                                        {option.text}
                                    </div>
                                );
                            }}
                        </For>
                    </>
                )}
            </For>
            <div class="compose-send-menu-separator" role="separator" />
            <div
                class="compose-send-menu-item compose-send-menu-link"
                role="menuitem"
                tabindex={-1}
                data-send-later-option="custom"
                onClick={() => {
                    props.on_custom_time();
                }}
                onKeyDown={activate(props.on_custom_time)}
            >
                {$t({defaultMessage: "Custom time"})}
            </div>
        </>
    );
}

// The custom time picker: a local date and time, from 5 minutes
// ahead, starting an hour ahead, as the web app's flatpickr.
export function CustomTimeForm(props: {
    now: Date;
    on_choose: (choice: ScheduleChoice) => void;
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
