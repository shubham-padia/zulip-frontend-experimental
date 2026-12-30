// The message actions menu's "Remind me about this" page, as
// zulip/zulip's schedule_message_popover.hbs for a reminder and
// compose_send_menu_popover.ts (Apache-2.0): a note, and the times
// that a message can be sent later at.

import "./remind_menu.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId} from "solid-js";

import {TextArea, text_area_formats} from "../controls/text_area.tsx";
import {$t} from "../i18n.ts";
import type {MessageActions} from "../message_actions/message_actions.ts";
import {SendLaterPages} from "../scheduled_messages/schedule_options.tsx";
import {use_app} from "../state/app_context.ts";

import {reminder_notes_supported} from "./reminders_data.ts";

export function RemindMenu(props: {
    message_id: number;
    message_actions: MessageActions;
}): JSX.Element {
    const {state} = use_app();
    const [note, set_note] = createSignal("");
    const note_id = createUniqueId();

    return (
        <div class="remind-menu">
            <SendLaterPages
                heading={$t({defaultMessage: "Schedule reminder"})}
                twenty_four_hour_time={state.user_settings.twenty_four_hour_time}
                on_choose={({timestamp}) => {
                    props.message_actions.schedule_reminder(
                        props.message_id,
                        timestamp,
                        note().trim(),
                    );
                }}
            >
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
            </SendLaterPages>
        </div>
    );
}
