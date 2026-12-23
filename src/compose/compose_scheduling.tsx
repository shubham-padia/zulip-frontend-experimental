// Scheduling the compose box's message, and editing a scheduled one, as
// zulip/zulip's web/src/scheduled_messages.ts and compose.js
// (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createSignal, untrack} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {$t} from "../i18n.ts";
import type {ScheduleBannerState} from "../scheduled_messages/schedule_banner.tsx";
import {ScheduleBanner} from "../scheduled_messages/schedule_banner.tsx";
import type {ScheduleChoice} from "../scheduled_messages/schedule_options.tsx";
import {scheduled_message_editing} from "../scheduled_messages/scheduled_message_editing.ts";
import {scheduled_message_compose_options} from "../scheduled_messages/scheduled_messages_data.ts";
import {use_app} from "../state/app_context.ts";
import type {MessageRecipient} from "../state/types.ts";

import type {ComposeStartOptions} from "./compose_state.ts";

export type ComposeScheduling = {
    schedule: (choice: ScheduleChoice, wildcard_acknowledged?: boolean) => Promise<void>;
    // When to send a message whose wildcard mention the user has yet to
    // confirm, if not now.
    to_confirm: () => ScheduleChoice | undefined;
    // Whether the box edits a scheduled message.
    is_editing: () => boolean;
    // Deletes the scheduled message that the box edits, before sending
    // it now. Returns whether that worked.
    unschedule_edited: () => Promise<boolean>;
    forget_to_confirm: () => void;
    // Ends editing a scheduled message, and closes the banner.
    forget: () => void;
    // The time that the message had, for the menu to offer again.
    earlier_time: () => number | undefined;
    // The banner about scheduling the message.
    view: () => JSX.Element;
};

export function create_compose_scheduling(options: {
    is_open: () => boolean;
    start: (start_options: ComposeStartOptions) => void;
    focus_message: () => void;
    // Returns whether the message was a command, such as /dark.
    run_command: () => boolean;
    // Where the message goes, or undefined after showing what is wrong.
    validated_recipient: (wildcard_acknowledged: boolean) => MessageRecipient | undefined;
    get_content: () => string;
    clear_error: () => void;
    clear_sent: () => void;
}): ComposeScheduling {
    const {state, actions} = use_app();
    // A banner about scheduling the message.
    const [banner, set_banner] = createSignal<ScheduleBannerState | undefined>(undefined);
    // When to send a message whose wildcard mention the user has yet to
    // confirm, rather than now.
    const [to_confirm, set_to_confirm] = createSignal<ScheduleChoice | undefined>(undefined);
    // The scheduled message that the box edits: saving it, or
    // scheduling it at another time, changes it rather than
    // scheduling a new one.
    const [editing, set_editing] = createSignal<
        {scheduled_message_id: number; timestamp: number} | undefined
    >(undefined);

    function show_error(request_error: unknown): void {
        set_banner({
            kind: "error",
            message: error_text(request_error, $t({defaultMessage: "An unknown error occurred."})),
        });
    }

    function forget(): void {
        set_editing(undefined);
        set_banner(undefined);
    }

    // Sending a scheduled message that the box edits sends it now, so
    // it is no longer scheduled.
    async function unschedule_edited(): Promise<boolean> {
        const edited = editing();
        if (edited !== undefined) {
            try {
                await actions.delete_scheduled_message(edited.scheduled_message_id);
            } catch (request_error) {
                show_error(request_error);
                return false;
            }
        }
        return true;
    }

    // Scheduling, as Zulip's compose.schedule_message_to_custom_date:
    // the box empties once the server has the message.
    async function schedule(choice: ScheduleChoice, wildcard_acknowledged = false): Promise<void> {
        if (options.run_command()) {
            return;
        }
        const to = options.validated_recipient(wildcard_acknowledged);
        if (to === undefined) {
            set_to_confirm(choice);
            return;
        }
        set_to_confirm(undefined);
        options.clear_error();
        set_banner(undefined);
        const edited = editing();
        try {
            let scheduled_message_id: number;
            if (edited === undefined) {
                scheduled_message_id = await actions.schedule_message(
                    to,
                    options.get_content(),
                    choice.timestamp,
                );
            } else {
                scheduled_message_id = edited.scheduled_message_id;
                await actions.update_scheduled_message(
                    scheduled_message_id,
                    to,
                    options.get_content(),
                    choice.timestamp,
                );
                set_editing(undefined);
            }
            options.clear_sent();
            set_banner({
                kind: "scheduled",
                scheduled_message_id,
                timestamp: choice.timestamp,
                below_minimum: choice.below_minimum,
            });
        } catch (request_error) {
            show_error(request_error);
        }
        options.focus_message();
    }

    // As Zulip's undo_scheduled_message: the message goes back to
    // the box, no longer scheduled.
    async function undo_schedule(scheduled_message_id: number): Promise<void> {
        const scheduled_message = state.scheduled_messages[scheduled_message_id];
        try {
            await actions.delete_scheduled_message(scheduled_message_id);
        } catch (request_error) {
            show_error(request_error);
            return;
        }
        if (scheduled_message === undefined) {
            set_banner(undefined);
            return;
        }
        options.start(scheduled_message_compose_options(scheduled_message, state));
        set_banner({
            kind: "unscheduled",
            timestamp: scheduled_message.scheduled_delivery_timestamp,
        });
    }

    // Edits a scheduled message, such as one clicked in the scheduled
    // messages view, as the web app's open_scheduled_message_in_compose.
    const edit_requests = scheduled_message_editing(state);
    createEffect(
        () => edit_requests.request_count(),
        () => {
            const requested_id = edit_requests.take_request();
            if (requested_id === undefined) {
                return;
            }
            untrack(() => {
                const scheduled_message = state.scheduled_messages[requested_id];
                if (scheduled_message === undefined) {
                    return;
                }
                options.start(scheduled_message_compose_options(scheduled_message, state));
                set_editing({
                    scheduled_message_id: requested_id,
                    timestamp: scheduled_message.scheduled_delivery_timestamp,
                });
                set_banner({
                    kind: "editing",
                    timestamp: scheduled_message.scheduled_delivery_timestamp,
                });
            });
        },
    );
    // A scheduled message that is sent or deleted while the box edits
    // it is no longer scheduled, so scheduling the box's message again
    // makes a new one.
    createEffect(
        () => {
            const edited = editing();
            return edited !== undefined &&
                state.scheduled_messages[edited.scheduled_message_id] === undefined
                ? edited
                : undefined;
        },
        (gone) => {
            if (gone !== undefined) {
                set_editing(undefined);
                set_banner({kind: "unscheduled", timestamp: gone.timestamp});
            }
        },
    );
    // Closing the box, such as for a narrow, ends editing and its
    // banners.
    createEffect(
        () => options.is_open(),
        (is_open) => {
            if (!is_open) {
                forget();
            }
        },
    );

    return {
        schedule,
        to_confirm,
        is_editing: () => editing() !== undefined,
        unschedule_edited,
        forget_to_confirm() {
            set_to_confirm(undefined);
        },
        forget,
        earlier_time() {
            const current = banner();
            return current?.kind === "unscheduled" || current?.kind === "editing"
                ? current.timestamp
                : undefined;
        },
        view: () => (
            <Show when={banner()}>
                {(shown) => (
                    <ScheduleBanner
                        banner={shown()}
                        on_undo={(scheduled_message_id) => {
                            void undo_schedule(scheduled_message_id);
                        }}
                        on_schedule={(timestamp) => {
                            void schedule({timestamp, below_minimum: false});
                        }}
                        on_dismiss={() => {
                            set_banner(undefined);
                            options.focus_message();
                        }}
                    />
                )}
            </Show>
        ),
    };
}
