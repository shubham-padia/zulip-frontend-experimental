// A message's reminders, under it, as zulip/zulip's
// message_reminders.hbs and message_reminder.ts's
// rerender_reminders_for_message (Apache-2.0): "Reminder scheduled
// for ...", linking the reminders view.

import "./message_reminders.css";
import "../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {$t_parts} from "../i18n.ts";
import {navigation_icons} from "../icons.tsx";
import {format_send_at_time} from "../scheduled_messages/scheduled_messages_data.ts";
import {use_app} from "../state/app_context.ts";

import {reminder_to_show, reminders_for_message} from "./reminders_data.ts";

export function MessageReminders(props: {message_id: number}): JSX.Element {
    const {state} = use_app();
    const reminders = createMemo(() => reminders_for_message(state, props.message_id));
    return (
        <Show when={reminders().length > 0}>
            <div class="message-reminders">
                <For each={reminders()}>
                    {(reminder) => (
                        <p class="message-reminder" data-reminder-id={reminder.reminder_id}>
                            <navigation_icons.reminders class="message-reminder-icon" />
                            <span>
                                <For
                                    each={$t_parts<JSX.Element>(
                                        {
                                            defaultMessage:
                                                "<z-link>Reminder</z-link> scheduled for {formatted_delivery_time}.",
                                        },
                                        {
                                            "z-link": (parts) => (
                                                <a
                                                    class="text-link"
                                                    href="#reminders"
                                                    onClick={() => {
                                                        reminder_to_show.set(
                                                            state,
                                                            reminder.reminder_id,
                                                        );
                                                    }}
                                                >
                                                    {parts}
                                                </a>
                                            ),
                                            formatted_delivery_time: format_send_at_time(
                                                reminder.scheduled_delivery_timestamp,
                                                state.user_settings.twenty_four_hour_time,
                                            ),
                                        },
                                    )}
                                >
                                    {(part) => part}
                                </For>
                            </span>
                        </p>
                    )}
                </For>
            </div>
        </Show>
    );
}
