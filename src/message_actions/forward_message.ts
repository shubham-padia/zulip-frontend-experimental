// Forwards a message with one tap, and says so in a toast, from which
// the user can take it back.

import {error_text} from "../api/error_text.ts";
import {message_length_status} from "../compose/compose_limit.ts";
import type {QuoteOptions} from "../compose/compose_reply.ts";
import {forward_messages, get_forward_content} from "../compose/compose_reply.ts";
import {content_to_send} from "../compose/compose_validate.ts";
import type {HotkeyFeedback} from "../hotkeys/hotkey_feedback.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {$t} from "../i18n.ts";
import {message_hash} from "../message_link.ts";
import {can_delete_message} from "../state/message_permissions.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppActions, AppState, MessageRecipient} from "../state/types.ts";

import {can_undo_sending_to, forward_place_name} from "./forward_places.ts";

// Long enough to notice a wrong tap.
const TOAST_DURATION_MS = 10_000;

// Until then, the answer is as good as at once.
const SENDING_DELAY_MS = 500;

// Says that it is sending while a slow task runs, so that the user does
// not tap again.
async function with_sending_toast<Result>(
    state: AppState,
    task: () => Promise<Result>,
): Promise<Result> {
    const feedback = hotkey_feedback(state);
    const sending: HotkeyFeedback = {
        text: $t({defaultMessage: "Sending…"}),
        in_progress: true,
    };
    const timer = setTimeout(() => {
        feedback.show(sending);
    }, SENDING_DELAY_MS);
    try {
        return await task();
    } finally {
        clearTimeout(timer);
        feedback.hide(sending);
    }
}

function show_sent(
    message_id: number,
    to: MessageRecipient,
    state: AppState,
    actions: AppActions,
): void {
    const feedback = hotkey_feedback(state);
    const message = state.messages[message_id];

    async function undo(): Promise<void> {
        feedback.hide(sent);
        try {
            await actions.delete_message(message_id);
        } catch (error) {
            feedback.show({
                kind: "failed",
                text: error_text(error, $t({defaultMessage: "Error deleting message"})),
            });
        }
    }

    const sent: HotkeyFeedback = {
        kind: "done",
        text: $t(
            {defaultMessage: "Sent to {conversation}"},
            {conversation: forward_place_name(to, state)},
        ),
        waits: true,
        duration_ms: TOAST_DURATION_MS,
        ...(message !== undefined && {
            ...(can_delete_message(state, message) && {
                action: {
                    label: $t({defaultMessage: "Undo"}),
                    run() {
                        void undo();
                    },
                },
            }),
            other_action: {
                label: $t({defaultMessage: "Open"}),
                run() {
                    feedback.hide(sent);
                    window.location.hash = message_hash(message, make_narrow_url_context(state));
                },
            },
        }),
    };
    feedback.show(sent);
}

export async function forward_to(
    to: MessageRecipient,
    options: QuoteOptions & {
        actions: AppActions;
        // It sends at once, and does not open the message box.
        on_sending: () => void;
    },
): Promise<void> {
    const {state, actions} = options;
    // Where a wrong tap could not be taken back, the user sends it from
    // the message box.
    if (!can_undo_sending_to(to, state)) {
        await forward_messages(options, to);
        return;
    }
    options.on_sending();
    const content = content_to_send(
        await with_sending_toast(state, async () => get_forward_content(options)),
    );
    if (message_length_status(content, state.realm.max_message_length).level === "over") {
        await forward_messages(options, to);
        return;
    }

    const feedback = hotkey_feedback(state);
    let failure: HotkeyFeedback | undefined;
    let failed_local_id: number | undefined;

    function hide_failure(): void {
        if (failure !== undefined) {
            feedback.hide(failure);
            failure = undefined;
        }
    }

    async function attempt(request: () => Promise<void>): Promise<void> {
        try {
            await with_sending_toast(state, request);
        } catch (error) {
            failure = {
                kind: "failed",
                title: $t({defaultMessage: "Message not sent"}),
                text: error_text(error),
                waits: true,
                duration_ms: TOAST_DURATION_MS,
                action: {
                    label: $t({defaultMessage: "Try again"}),
                    run() {
                        hide_failure();
                        void attempt(send_again);
                    },
                },
            };
            feedback.show(failure);
        }
    }

    async function send(): Promise<void> {
        await actions.send_message(to, content, {
            on_sent({message_id}) {
                show_sent(message_id, to, state, actions);
            },
            on_failed(local_id) {
                failed_local_id = local_id;
            },
            on_delivered_late: hide_failure,
        });
    }

    async function send_again(): Promise<void> {
        // The user may have dismissed the failed message in its
        // conversation.
        await (failed_local_id === undefined || state.messages[failed_local_id] === undefined
            ? send()
            : actions.resend_message(failed_local_id));
    }

    await attempt(send);
}
