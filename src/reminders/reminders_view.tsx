// The reminders view, #reminders, as zulip/zulip's
// reminders_overlay_ui.ts and reminder_list.hbs (Apache-2.0): the
// reminders that Notification Bot is to send the user, the next one
// first. Each is a card, as in the scheduled messages view.

import "./reminders.css";

import type {JSX} from "@solidjs/web";
import {For, createMemo} from "solid-js";

import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {navigation_icons} from "../icons.tsx";
import {SendLaterCard, SendLaterView} from "../scheduled_messages/send_later.tsx";
import {use_app} from "../state/app_context.ts";

import {reminder_to_show, sorted_reminders} from "./reminders_data.ts";

export function RemindersView(): JSX.Element {
    const {state, actions} = use_app();
    const reminders = createMemo(() => sorted_reminders(state));

    // The reminder whose link was clicked, for this time only.
    function take_reminder_to_show(view: HTMLElement): HTMLElement | null {
        const reminder_id = reminder_to_show.get(state);
        reminder_to_show.set(state, undefined);
        return reminder_id === undefined
            ? null
            : view.querySelector<HTMLElement>(
                  `[data-reminder-id="${CSS.escape(String(reminder_id))}"]`,
              );
    }

    return (
        <SendLaterView
            class="reminders-view"
            is_empty={reminders().length === 0}
            empty_icon={<navigation_icons.reminders class="app-icon" />}
            empty_title={$t({defaultMessage: "No reminders scheduled."})}
            first_card={take_reminder_to_show}
        >
            <For each={reminders()}>
                {(reminder) => (
                    <SendLaterCard
                        class="reminder"
                        data-reminder-id={reminder.reminder_id}
                        recipient={
                            <span class="scheduled-message-dm">
                                <navigation_icons.direct_message class="scheduled-message-recipient-icon" />
                                <span class="scheduled-message-dm-label">
                                    {$t({defaultMessage: "Notification Bot to you"})}
                                </span>
                            </span>
                        }
                        failure={
                            reminder.failed
                                ? $t({
                                      defaultMessage:
                                          "This message could not be sent at the scheduled time.",
                                  })
                                : undefined
                        }
                        scheduled_delivery_timestamp={reminder.scheduled_delivery_timestamp}
                        rendered_content={reminder.rendered_content}
                        // As the web app's overlay, a reminder cannot
                        // be edited; its body takes the focus so that
                        // the arrow keys and Delete reach it, and its
                        // links open.
                        body={{class: "reminder-body", "data-nav-col": "body"}}
                        delete_label={$t({defaultMessage: "Delete reminder"})}
                        on_delete={() => {
                            void report_failure(
                                state,
                                actions.delete_reminder(reminder.reminder_id),
                            );
                        }}
                    />
                )}
            </For>
        </SendLaterView>
    );
}
