// Tells the server when the user types in the compose box.

import {onSettled} from "solid-js";

import {use_app} from "../state/app_context.ts";

import type {ComposeRecipient} from "./compose_recipient.ts";
import {create_typing_status, typing_recipient} from "./compose_typing.ts";

// Returns what to call with the text at each change, and with
// undefined once the user stopped writing.
export function use_compose_typing(
    recipient: () => ComposeRecipient,
): (message_content: string | undefined) => void {
    const {state, actions} = use_app();
    // Typing notifications, as in Zulip's typing.ts.
    const typing = create_typing_status({
        now: () => Date.now(),
        notify(to, op) {
            actions.set_typing_status(to, op);
        },
        set_timeout: (callback, milliseconds) => window.setTimeout(callback, milliseconds),
        clear_timeout(timer) {
            window.clearTimeout(timer);
        },
    });

    // The text is an argument, since the compose state shows a new
    // text only after a flush.
    function update_typing(message_content: string | undefined): void {
        typing.update(
            message_content === undefined
                ? undefined
                : typing_recipient(recipient(), message_content, state),
            {
                started_wait: state.realm.server_typing_started_wait_period_milliseconds,
                stopped_wait: state.realm.server_typing_stopped_wait_period_milliseconds,
            },
        );
    }

    onSettled(() => () => {
        update_typing(undefined);
    });
    return update_typing;
}
