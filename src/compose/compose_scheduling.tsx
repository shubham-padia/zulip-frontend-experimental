// Scheduling the compose box's message, and taking one back, as
// zulip/zulip's web/src/scheduled_messages.ts and compose.js
// (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createSignal, untrack} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {is_typing_target} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import type {ScheduleBannerState} from "../scheduled_messages/schedule_banner.tsx";
import {ScheduleBanner} from "../scheduled_messages/schedule_banner.tsx";
import type {ScheduleChoice} from "../scheduled_messages/schedule_options.tsx";
import {scheduled_message_editing} from "../scheduled_messages/scheduled_message_editing.ts";
import {scheduled_message_compose_options} from "../scheduled_messages/scheduled_messages_data.ts";
import type {WaitingMessageInfo} from "../scheduled_messages/waiting_message.tsx";
import {WaitingMessage} from "../scheduled_messages/waiting_message.tsx";
import {use_app} from "../state/app_context.ts";
import type {MessageRecipient, ScheduledMessage} from "../state/types.ts";

import type {ComposeStartOptions, MessageToSchedule} from "./compose_state.ts";
import {compose_controller} from "./compose_state.ts";
import {keep_draft_sending} from "./failed_messages.ts";

export type ComposeScheduling = {
    schedule: (choice: ScheduleChoice, wildcard_acknowledged?: boolean) => Promise<void>;
    // When to send a message whose wildcard mention the user has yet to
    // confirm, if not now.
    to_confirm: () => ScheduleChoice | undefined;
    forget_to_confirm: () => void;
    // Whether the box has a message that the server is yet to
    // schedule, so that it is not sent, too.
    is_in_progress: () => boolean;
    // Forgets the time that the message had, and closes the banner.
    forget: () => void;
    // The time that the message had, for the menu to offer again.
    earlier_time: () => number | undefined;
    // The banner in the box about scheduling the message.
    view: () => JSX.Element;
    // The card above the box, once the message is scheduled.
    card: () => JSX.Element;
};

export function create_compose_scheduling(options: {
    is_open: () => boolean;
    // Changes when the user goes to another view.
    narrow_key: () => string | undefined;
    start: (start_options: ComposeStartOptions) => void;
    focus_message: () => void;
    // Returns whether the message was a command, such as /dark.
    run_command: () => boolean;
    // Where the message goes, or undefined after showing what is wrong.
    validated_recipient: (wildcard_acknowledged: boolean) => MessageRecipient | undefined;
    get_content: () => string;
    // Says which files the message will not have.
    without_files: () => string | undefined;
    clear_error: () => void;
    clear_sent: () => void;
}): ComposeScheduling {
    const {state, actions} = use_app();
    const compose = compose_controller(state);
    let in_progress: MessageToSchedule | undefined;
    // A banner about scheduling the message.
    const [banner, set_banner] = createSignal<ScheduleBannerState | undefined>(undefined);
    const [waiting, set_waiting] = createSignal<WaitingMessageInfo | undefined>(undefined);
    // When to send a message whose wildcard mention the user has yet to
    // confirm, rather than now.
    const [to_confirm, set_to_confirm] = createSignal<ScheduleChoice | undefined>(undefined);
    // The time of a message that is back in the box.
    const [earlier_time, set_earlier_time] = createSignal<number | undefined>(undefined);

    function show_error(request_error: unknown): void {
        set_banner({
            kind: "error",
            message: error_text(request_error, $t({defaultMessage: "An unknown error occurred."})),
        });
    }

    function forget(): void {
        set_earlier_time(undefined);
        set_banner(undefined);
        set_waiting(undefined);
    }

    function is_in_progress(): boolean {
        return in_progress !== undefined && compose.is_in_box(in_progress);
    }

    // Scheduling, as Zulip's compose.schedule_message_to_custom_date:
    // the box empties once the server has the message.
    async function schedule(choice: ScheduleChoice, wildcard_acknowledged = false): Promise<void> {
        if (is_in_progress() || options.run_command()) {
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
        const content = options.get_content();
        const from_narrow = options.narrow_key();
        const message = compose.start_scheduling();
        in_progress = message;
        const finished = Promise.withResolvers<undefined>();
        if (message !== undefined) {
            keep_draft_sending(message.draft_id, finished.promise);
        }
        try {
            const scheduled_message_id = await actions.schedule_message(
                to,
                content,
                choice.timestamp,
            );
            // On a slow connection, the user may have gone on to write
            // something else.
            if (message !== undefined && compose.is_in_box(message)) {
                set_earlier_time(undefined);
                options.clear_sent();
            }
            if (message !== undefined) {
                compose.scheduled(message);
            }
            // Another conversation has its own messages. This one's shows
            // that a message waits when the user comes back to it.
            if (options.narrow_key() === from_narrow) {
                set_waiting({
                    message: {
                        scheduled_message_id,
                        content,
                        rendered_content: "",
                        scheduled_delivery_timestamp: choice.timestamp,
                        failed: false,
                        ...(to.kind === "channel"
                            ? {type: "stream", stream_id: to.channel_id, topic: to.topic}
                            : {type: "private", user_ids: to.user_ids}),
                    },
                    below_minimum: choice.below_minimum,
                });
            }
        } catch (request_error) {
            if (message !== undefined) {
                compose.scheduling_failed(message.draft_id);
            }
            show_error(request_error);
        } finally {
            finished.resolve(undefined);
            if (in_progress === message) {
                in_progress = undefined;
            }
        }
        if (!is_typing_target(document.activeElement)) {
            options.focus_message();
        }
    }

    // Puts a message that is no longer scheduled in the box.
    function take_back(scheduled_message: ScheduledMessage): void {
        const timestamp = scheduled_message.scheduled_delivery_timestamp;
        options.start(scheduled_message_compose_options(scheduled_message, state));
        set_waiting(undefined);
        set_earlier_time(timestamp);
        set_banner({kind: "unscheduled", timestamp});
    }

    // As Zulip's undo_scheduled_message.
    async function undo_schedule({message}: WaitingMessageInfo): Promise<void> {
        const {scheduled_message_id} = message;
        const scheduled_message = state.scheduled_messages[scheduled_message_id] ?? message;
        try {
            await actions.delete_scheduled_message(scheduled_message_id);
        } catch (request_error) {
            show_error(request_error);
            return;
        }
        take_back(scheduled_message);
    }

    async function reschedule(
        {message}: WaitingMessageInfo,
        choice: ScheduleChoice,
    ): Promise<void> {
        set_banner(undefined);
        try {
            await actions.reschedule_message(message.scheduled_message_id, choice.timestamp);
        } catch (request_error) {
            show_error(request_error);
            return;
        }
        set_waiting((current) =>
            current?.message.scheduled_message_id === message.scheduled_message_id
                ? {
                      message: {...message, scheduled_delivery_timestamp: choice.timestamp},
                      below_minimum: choice.below_minimum,
                  }
                : current,
        );
    }

    // Edits a scheduled message, such as one clicked in the scheduled
    // messages view.
    const edit_requests = scheduled_message_editing(state);
    createEffect(
        () => edit_requests.request_count(),
        () => {
            const scheduled_message = edit_requests.take_request();
            if (scheduled_message !== undefined) {
                untrack(() => {
                    take_back(scheduled_message);
                });
            }
        },
    );
    // Closing the box, such as for a narrow, closes the banner.
    createEffect(
        () => options.is_open(),
        (is_open, was_open) => {
            // Not on mounting, which may open the box for an edit.
            if (!is_open && was_open === true) {
                forget();
            }
        },
    );

    createEffect(
        () => options.narrow_key(),
        () => {
            set_waiting(undefined);
        },
        {defer: true},
    );

    return {
        schedule,
        to_confirm,
        forget_to_confirm() {
            set_to_confirm(undefined);
        },
        is_in_progress,
        forget,
        earlier_time,
        view: () => (
            <Show when={banner()}>
                {(shown) => (
                    <ScheduleBanner
                        banner={shown()}
                        without_files={options.without_files()}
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
        card: () => (
            <Show when={waiting()}>
                {(shown) => (
                    <WaitingMessage
                        waiting={shown()}
                        on_change={(choice) => {
                            void reschedule(shown(), choice);
                        }}
                        on_cancel={() => {
                            void undo_schedule(shown());
                        }}
                        on_close={(had_focus) => {
                            set_waiting(undefined);
                            if (had_focus) {
                                options.focus_message();
                            }
                        }}
                    />
                )}
            </Show>
        ),
    };
}
