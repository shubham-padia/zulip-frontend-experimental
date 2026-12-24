// The message actions menu's "Remind me about this" page, as
// zulip/zulip's schedule_message_popover.hbs for a reminder and
// compose_send_menu_popover.ts (Apache-2.0): a note, the send later
// options' preset times, and a custom time, which the web app picks
// with flatpickr.

import "./remind_menu.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, createUniqueId} from "solid-js";

import {create_clock} from "../clock.ts";
import {Button} from "../controls/button.tsx";
import {DateTimePicker} from "../controls/date_time_picker.tsx";
import {TextArea, text_area_formats} from "../controls/text_area.tsx";
import {$t} from "../i18n.ts";
import type {MessageActions} from "../message_actions/message_actions.ts";
import {PopoverMenuSeparator} from "../popovers/popover.tsx";
import {custom_time_choice, initial_custom_time} from "../scheduled_messages/schedule_options.tsx";
import {get_filtered_send_opts} from "../scheduled_messages/scheduled_messages_data.ts";
import {use_app} from "../state/app_context.ts";

import {reminder_notes_supported} from "./reminders_data.ts";

// As the web app's SCHEDULING_MODAL_UPDATE_INTERVAL_IN_MILLISECONDS:
// the preset times follow the clock while the menu is open.
const UPDATE_INTERVAL_MS = 60 * 1000;

export function RemindMenu(props: {
    message_id: number;
    message_actions: MessageActions;
}): JSX.Element {
    const {state} = use_app();
    const {now} = create_clock(UPDATE_INTERVAL_MS);
    const [note, set_note] = createSignal("");
    const [custom, set_custom] = createSignal(false);
    const note_id = createUniqueId();

    const schedule = (timestamp: number): void => {
        props.message_actions.schedule_reminder(props.message_id, timestamp, note().trim());
    };

    return (
        <div
            class="remind-menu"
            role="group"
            aria-label={$t({defaultMessage: "Schedule reminder"})}
        >
            <div class="remind-menu-header">{$t({defaultMessage: "Schedule reminder"})}</div>
            <Show when={reminder_notes_supported(state)}>
                <label class="visually-hidden" for={note_id}>
                    {$t({defaultMessage: "Note"})}
                </label>
                <TextArea
                    formats={text_area_formats}
                    id={note_id}
                    class="remind-menu-note"
                    rows={2}
                    placeholder={$t({defaultMessage: "Note"})}
                    maxlength={state.realm.max_reminder_note_length}
                    value={note()}
                    on_input={set_note}
                />
            </Show>
            {/* Unlike a menu's, its items take part in Tab, which leads to
                them from the note. */}
            <Show
                when={custom()}
                fallback={
                    <div
                        class="remind-menu-options"
                        role="menu"
                        aria-label={$t({defaultMessage: "Schedule reminder"})}
                    >
                        <For
                            each={get_filtered_send_opts(
                                now(),
                                state.user_settings.twenty_four_hour_time,
                            )}
                        >
                            {(group) => (
                                <>
                                    <PopoverMenuSeparator />
                                    <For each={group}>
                                        {(option) => (
                                            <button
                                                type="button"
                                                role="menuitem"
                                                class="popover-menu-item"
                                                data-remind-option={option.key}
                                                onClick={() => {
                                                    schedule(option.timestamp);
                                                }}
                                            >
                                                <span class="popover-menu-item-label">
                                                    {option.text}
                                                </span>
                                            </button>
                                        )}
                                    </For>
                                </>
                            )}
                        </For>
                        <PopoverMenuSeparator />
                        <button
                            type="button"
                            role="menuitem"
                            class="popover-menu-item"
                            data-remind-option="custom"
                            data-keep-open=""
                            onClick={() => {
                                set_custom(true);
                            }}
                        >
                            <span class="popover-menu-item-label">
                                {$t({defaultMessage: "Custom time"})}
                            </span>
                        </button>
                    </div>
                }
            >
                <PopoverMenuSeparator />
                <div class="remind-menu-custom-time">
                    <span class="remind-menu-label">{$t({defaultMessage: "Custom time"})}</span>
                    <Button
                        variant="quiet"
                        size="small"
                        onClick={() => {
                            set_custom(false);
                        }}
                    >
                        {$t({defaultMessage: "Back"})}
                    </Button>
                </div>
                <DateTimePicker
                    initial={initial_custom_time(now())}
                    after={now()}
                    twenty_four_hour_time={state.user_settings.twenty_four_hour_time}
                    submit_label={$t({defaultMessage: "Schedule"})}
                    on_choose={(time) => {
                        schedule(custom_time_choice(time, new Date()).timestamp);
                    }}
                />
            </Show>
        </div>
    );
}
