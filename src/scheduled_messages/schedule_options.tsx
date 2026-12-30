// Choosing when to send a message or a reminder, as zulip/zulip's
// schedule_message_popover.hbs and compose_send_menu_popover.ts
// (Apache-2.0): a few preset times, and a custom time.

import "./schedule_options.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, flush} from "solid-js";

import {create_clock} from "../clock.ts";
import {SendMenuItem} from "../compose/send_menu_item.tsx";
import {DateTimePicker} from "../controls/date_time_picker.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {
    CalendarIcon,
    ChevronLeftIcon,
    ChevronRightIcon,
    ClockIcon,
    SunIcon,
    SunriseIcon,
} from "../icons.tsx";
import {PopoverMenuSeparator} from "../popovers/popover.tsx";

import type {SendLaterOption} from "./scheduled_messages_data.ts";
import {
    MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS,
    format_send_later_time,
    get_filtered_send_opts,
} from "./scheduled_messages_data.ts";

// As the web app's SCHEDULING_MODAL_UPDATE_INTERVAL_IN_MILLISECONDS.
const UPDATE_INTERVAL_MS = 60 * 1000;

const option_icons: Record<SendLaterOption["key"], IconComponent> = {
    today_nine_am: SunriseIcon,
    today_four_pm: SunIcon,
    tomorrow_nine_am: SunriseIcon,
    tomorrow_four_pm: SunIcon,
    monday_nine_am: CalendarIcon,
};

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

// The preset times, then a page for a custom time in the same place.
export function SendLaterPages(props: {
    heading: string;
    twenty_four_hour_time: boolean;
    // What the button for a custom time says, such as "Send tomorrow,
    // 9:00 AM".
    submit_label_at: (send_later_time: string) => string;
    on_choose: (choice: ScheduleChoice) => void;
    // What time a custom one is for the readers of the message.
    reader_times?: ((time: () => Date) => JSX.Element) | undefined;
    // What goes with the time, such as a reminder's note. It stays while
    // the pages change.
    children?: JSX.Element;
}): JSX.Element {
    // While the menu is open, a time may become too near to schedule
    // for, and midnight changes which days it offers.
    const {now, update} = create_clock(UPDATE_INTERVAL_MS);
    const [is_custom, set_is_custom] = createSignal(false);
    let custom_item: HTMLButtonElement | undefined;

    function go_back(): void {
        set_is_custom(false);
        flush();
        custom_item?.focus();
    }

    return (
        <div class="send-later-pages" role="group" aria-label={props.heading}>
            <Show
                when={is_custom()}
                fallback={<div class="send-later-heading">{props.heading}</div>}
            >
                <div class="send-later-heading send-later-heading-custom">
                    <IconButton
                        label={$t({defaultMessage: "Back"})}
                        icon={ChevronLeftIcon}
                        onClick={go_back}
                    />
                    {$t({defaultMessage: "Another day or time"})}
                </div>
            </Show>
            {props.children}
            <Show
                when={is_custom()}
                fallback={
                    <div role="menu" aria-label={props.heading}>
                        <For
                            each={get_filtered_send_opts(now(), props.twenty_four_hour_time)}
                            keyed={(option) => option.key}
                        >
                            {(option) => (
                                <SendMenuItem
                                    send_later_option={option().key}
                                    on_choose={() => {
                                        props.on_choose({
                                            timestamp: option().timestamp,
                                            below_minimum: false,
                                        });
                                    }}
                                >
                                    {option_icons[option().key]({class: "popover-menu-item-icon"})}
                                    <span class="popover-menu-item-label">{option().name}</span>
                                    <span class="send-later-when">{option().when}</span>
                                </SendMenuItem>
                            )}
                        </For>
                        <PopoverMenuSeparator />
                        <SendMenuItem
                            ref={(element) => {
                                custom_item = element;
                            }}
                            send_later_option="custom"
                            keep_open
                            on_choose={() => {
                                update();
                                set_is_custom(true);
                            }}
                        >
                            <ClockIcon class="popover-menu-item-icon" />
                            <span class="popover-menu-item-label">
                                {$t({defaultMessage: "Another day or time"})}
                            </span>
                            <ChevronRightIcon class="popover-menu-item-icon send-later-arrow" />
                        </SendMenuItem>
                    </div>
                }
            >
                <DateTimePicker
                    initial={initial_custom_time(now())}
                    after={now()}
                    twenty_four_hour_time={props.twenty_four_hour_time}
                    submit_label={$t({defaultMessage: "Schedule"})}
                    submit_label_at={(time) =>
                        props.submit_label_at(
                            format_send_later_time(
                                new Date(custom_time_choice(time, now()).timestamp * 1000),
                                now(),
                                props.twenty_four_hour_time,
                            ),
                        )
                    }
                    on_choose={(time) => {
                        props.on_choose(custom_time_choice(time, new Date()));
                    }}
                    details={(time) => (
                        <>
                            <Show when={custom_time_choice(time(), now()).below_minimum}>
                                <p class="send-later-minimum">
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
            </Show>
        </div>
    );
}
