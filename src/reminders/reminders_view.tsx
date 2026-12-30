// The reminders view, #reminders, as zulip/zulip's
// reminders_overlay_ui.ts and reminder_list.hbs (Apache-2.0): the
// reminders that Notification Bot is to send the user, the next one
// first. Each is a card, as in the scheduled messages view.

import type {JSX} from "@solidjs/web";
import {For, createMemo} from "solid-js";

import {create_today} from "../clock.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {NOTIFICATION_BOT_EMAIL} from "../message_actions/read_receipts.ts";
import {get_by_email} from "../people.ts";
import {SendLaterCard, SendLaterView} from "../scheduled_messages/send_later.tsx";
import {use_app} from "../state/app_context.ts";
import {UnsentDirectMessageHeader} from "../views/unsent_message.tsx";

import {reminder_to_show, sorted_reminders} from "./reminders_data.ts";

export function RemindersView(): JSX.Element {
    const {state, actions} = use_app();
    const today = create_today();
    const reminders = createMemo(() => sorted_reminders(state));
    const notification_bot = createMemo(() => get_by_email(NOTIFICATION_BOT_EMAIL, state));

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
            empty_title={$t({defaultMessage: "No reminders scheduled."})}
            help_path="/help/schedule-a-reminder"
            first_card={take_reminder_to_show}
        >
            <For each={reminders()}>
                {(reminder) => (
                    <SendLaterCard
                        class="reminder"
                        data-reminder-id={reminder.reminder_id}
                        today={today()}
                        sender_id={notification_bot()?.user_id}
                        sender_name="Notification Bot"
                        header={(date) => (
                            <UnsentDirectMessageHeader
                                user_ids={[state.current_user_id]}
                                label={$t({defaultMessage: "Notification Bot to you"})}
                                date={date}
                            />
                        )}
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
                        body={{
                            role: "group",
                            "aria-label": $t({defaultMessage: "Reminder"}),
                            "data-nav-col": "body",
                        }}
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
