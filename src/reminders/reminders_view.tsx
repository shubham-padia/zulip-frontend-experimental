// The reminders view, #reminders, as zulip/zulip's
// reminders_overlay_ui.ts and reminder_list.hbs (Apache-2.0): the
// reminders that Notification Bot is to send the user, the next one
// first. Each is a card in the style of the scheduled messages
// view, whose classes it shares.

import "../scheduled_messages/scheduled_messages.css";
import "./reminders.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, onSettled} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {AlarmClockIcon, CircleAlertIcon, DirectMessageIcon, TrashIcon} from "../icons.tsx";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {format_send_at_time} from "../scheduled_messages/scheduled_messages_data.ts";
import {use_app} from "../state/app_context.ts";
import type {Reminder} from "../state/types.ts";
import {scroll_to_rest_of_card} from "../views/card_list.ts";
import {use_card_view_hotkeys} from "../views/card_view_hotkeys.ts";
import {EmptyState} from "../views/empty_state.tsx";
import {
    focus_first_row,
    focus_row,
    grid_key_of,
    handle_view_keydown,
    navigable_rows,
} from "../views/grid_navigation.ts";

import {reminder_to_show, sorted_reminders} from "./reminders_data.ts";

function ReminderCard(props: {reminder: Reminder; on_delete: () => void}): JSX.Element {
    const {state} = use_app();
    return (
        <article
            class="scheduled-message reminder"
            data-reminder-id={props.reminder.reminder_id}
            data-nav-row=""
            onKeyDown={(event) => {
                if (
                    (event.key === "Delete" || event.key === "Backspace") &&
                    !event.altKey &&
                    !event.ctrlKey &&
                    !event.metaKey
                ) {
                    event.preventDefault();
                    props.on_delete();
                }
            }}
        >
            <div class="scheduled-message-header">
                <span class="scheduled-message-recipient">
                    <span class="scheduled-message-dm">
                        <DirectMessageIcon class="scheduled-message-recipient-icon" />
                        <span class="scheduled-message-dm-label">
                            {$t({defaultMessage: "Notification Bot to you"})}
                        </span>
                    </span>
                </span>
                <Show when={props.reminder.failed}>
                    <span
                        class="scheduled-message-failed"
                        role="img"
                        data-tooltip={$t({
                            defaultMessage:
                                "This reminder could not be sent at the scheduled time.",
                        })}
                        aria-label={$t({
                            defaultMessage:
                                "This reminder could not be sent at the scheduled time.",
                        })}
                    >
                        <CircleAlertIcon class="scheduled-message-failed-icon" />
                    </span>
                </Show>
                <time
                    class="scheduled-message-time"
                    datetime={new Date(
                        props.reminder.scheduled_delivery_timestamp * 1000,
                    ).toISOString()}
                >
                    {format_send_at_time(
                        props.reminder.scheduled_delivery_timestamp,
                        state.user_settings.twenty_four_hour_time,
                    )}
                </time>
                <IconButton
                    class="scheduled-message-delete"
                    label={$t({defaultMessage: "Delete"})}
                    tooltip={$t({defaultMessage: "Delete reminder"})}
                    icon={TrashIcon}
                    tone="danger"
                    data-nav-col="delete"
                    data-tooltip-hotkey="Backspace"
                    onClick={() => {
                        props.on_delete();
                    }}
                />
            </div>
            {/* As the web app's overlay, a reminder cannot be edited;
                its body takes the focus so that the arrow keys and
                Delete reach it, and its links open. */}
            <div
                class="scheduled-message-body reminder-body"
                tabindex={0}
                data-nav-col="body"
                data-nav-default=""
            >
                <RenderedContent
                    class="scheduled-message-content"
                    message={{
                        content: props.reminder.rendered_content,
                        is_stream_wildcard_mentioned: false,
                        is_topic_wildcard_mentioned: false,
                    }}
                />
            </div>
        </article>
    );
}

export function RemindersView(): JSX.Element {
    const {state, actions} = use_app();
    const reminders = createMemo(() => sorted_reminders(state));
    let view: HTMLDivElement | undefined;

    function delete_reminder(reminder: Reminder): void {
        // The focus moves on to the next reminder, or back to the one
        // before when it was the last, as in the web app's overlay.
        const row = view?.querySelector<HTMLElement>(
            `[data-reminder-id="${CSS.escape(String(reminder.reminder_id))}"]`,
        );
        if (row?.contains(document.activeElement) === true) {
            const rows = view === undefined ? [] : navigable_rows(view);
            const index = rows.indexOf(row);
            const next = rows[index + 1] ?? rows[index - 1];
            if (next !== undefined) {
                focus_row(next);
            }
        }
        void report_failure(state, actions.delete_reminder(reminder.reminder_id));
    }

    use_card_view_hotkeys();

    // As in Inbox, an arrow key with nothing focused goes to the
    // first reminder.
    onSettled(() => {
        const reminder_id = reminder_to_show.get(state);
        reminder_to_show.set(state, undefined);
        const row =
            reminder_id === undefined
                ? null
                : view?.querySelector<HTMLElement>(
                      `[data-reminder-id="${CSS.escape(String(reminder_id))}"]`,
                  );
        // As Zulip, the first reminder has focus otherwise, for the
        // keyboard.
        if (row instanceof HTMLElement) {
            focus_row(row);
        } else if (view !== undefined) {
            focus_first_row(view);
        }
        const on_document_keydown = (event: KeyboardEvent): void => {
            const key = grid_key_of(event);
            if (
                view !== undefined &&
                event.target === document.body &&
                (key === "down" || key === "up")
            ) {
                event.preventDefault();
                focus_first_row(view);
            }
        };
        document.addEventListener("keydown", on_document_keydown);
        return () => {
            document.removeEventListener("keydown", on_document_keydown);
        };
    });

    return (
        <div
            ref={(element) => {
                view = element;
            }}
            class="view-page reminders-view"
            onKeyDown={(event) => {
                if (view === undefined) {
                    return;
                }
                const row = event.target.closest<HTMLElement>("[data-nav-row]");
                if (row !== null && scroll_to_rest_of_card(row, grid_key_of(event))) {
                    event.preventDefault();
                    return;
                }
                handle_view_keydown(event, view);
            }}
        >
            <div class="view-page-content">
                <Show
                    when={reminders().length > 0}
                    fallback={
                        <EmptyState
                            icon={<AlarmClockIcon class="app-icon" />}
                            title={$t({defaultMessage: "No reminders scheduled."})}
                        />
                    }
                >
                    <div class="scheduled-messages-list reminders-list">
                        <For each={reminders()}>
                            {(reminder) => (
                                <ReminderCard
                                    reminder={reminder}
                                    on_delete={() => {
                                        delete_reminder(reminder);
                                    }}
                                />
                            )}
                        </For>
                    </div>
                </Show>
            </div>
        </div>
    );
}
