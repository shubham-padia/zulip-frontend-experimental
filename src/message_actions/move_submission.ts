// Sending the move that the move dialog describes, and what the dialog
// shows when the server refuses it.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import {error_text} from "../api/error_text.ts";
import type {MoveTimeLimit} from "../api/messages.ts";
import {move_time_limit_of} from "../api/messages.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import type {MessageMove} from "../state/types.ts";

import type {TopicRef} from "./message_move.ts";

type PartialMove = {limit: MoveTimeLimit; move: MessageMove};

type MoveSubmission = {
    saving: Accessor<boolean>;
    error: Accessor<string | undefined>;
    set_error: (error: string | undefined) => void;
    // After the server refused to move messages older than its time
    // limits, the move of the others, which the user may confirm.
    partial: Accessor<PartialMove | undefined>;
    submit_move: (move: MessageMove) => Promise<void>;
    confirm_partial: () => Promise<void>;
};

export function create_move_submission(options: {
    from: TopicRef;
    // The message whose move is asked for. Without it, the whole topic
    // moves.
    message_id: number | undefined;
    on_moved: (move: MessageMove) => void;
}): MoveSubmission {
    const {actions} = use_app();
    const [saving, set_saving] = createSignal(false);
    const [error, set_error] = createSignal<string | undefined>(undefined);
    const [partial, set_partial] = createSignal<PartialMove | undefined>(undefined);

    async function send(message_id: number, move: MessageMove): Promise<void> {
        set_saving(true);
        set_error(undefined);
        try {
            await actions.move_messages(message_id, move);
            options.on_moved(move);
        } catch (error_) {
            const limit = move_time_limit_of(error_);
            if (limit !== undefined && partial() === undefined) {
                set_partial({limit, move});
                return;
            }
            set_error(error_text(error_, $t({defaultMessage: "Could not move the messages."})));
        } finally {
            set_saving(false);
        }
    }

    async function submit_move(move: MessageMove): Promise<void> {
        if (options.message_id !== undefined) {
            await send(options.message_id, move);
            return;
        }
        set_saving(true);
        let message_id: number | undefined;
        try {
            message_id = await actions.get_topic_message_id(
                options.from.stream_id,
                options.from.topic,
            );
        } catch (error_) {
            set_error(error_text(error_, $t({defaultMessage: "Error moving topic"})));
            return;
        } finally {
            set_saving(false);
        }
        if (message_id === undefined) {
            set_error($t({defaultMessage: "There are no messages to move."}));
            return;
        }
        await send(message_id, move);
    }

    // As the web app's handle_message_move_failure_due_to_time_limit:
    // the messages the user may move are the newest ones of the
    // topic.
    async function confirm_partial(): Promise<void> {
        const current = partial();
        if (current === undefined || saving()) {
            return;
        }
        await send(current.limit.first_message_id_allowed_to_move, {
            ...current.move,
            propagate_mode: "change_later",
        });
    }

    return {saving, error, set_error, partial, submit_move, confirm_partial};
}
