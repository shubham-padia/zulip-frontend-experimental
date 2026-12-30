// Submitting one of the forms for logging in: one request at a time,
// with the server's errors, or one for a request that failed.

import type {Accessor} from "solid-js";
import {createSignal, flush} from "solid-js";

import {$t} from "../i18n.ts";

function unknown_error(): string {
    return $t({defaultMessage: "Something went wrong. Please wait a few seconds and try again."});
}

export type LoginSubmission = {
    pending: Accessor<boolean>;
    errors: Accessor<string[]>;
    // Whether the errors are about what the user typed, and not about
    // the connection, say.
    is_refused: Accessor<boolean>;
    on_submit: (event: SubmitEvent) => void;
};

// What went wrong, if it is not about what the user typed.
export class LoginProblem extends Error {}

// The server's errors. An answer without any is not a refusal of what
// the user typed, but something else that went wrong.
export function refusal_errors(errors: string[]): string[] {
    if (errors.length === 0) {
        throw new Error("The server refused to log in without a reason.");
    }
    return errors;
}

export function create_login_submission(options: {
    // Gets the button that the user pressed, if any, and resolves to
    // the errors to show, if any.
    submit: (submitter: HTMLElement | null) => Promise<string[]>;
    initial_errors?: string[];
    // The field to try again in, as the server's page focuses.
    retry_field_id: string;
}): LoginSubmission {
    const [pending, set_pending] = createSignal(false);
    const [errors, set_errors] = createSignal<string[]>(options.initial_errors ?? []);
    const [is_refused, set_is_refused] = createSignal(false);

    async function run(submitter: HTMLElement | null): Promise<void> {
        set_pending(true);
        set_errors([]);
        set_is_refused(false);
        try {
            const refusals = await options.submit(submitter);
            set_errors(refusals);
            set_is_refused(refusals.length > 0);
        } catch (error) {
            set_errors([
                // fetch() rejects with a TypeError when the network
                // fails.
                error instanceof TypeError
                    ? $t({defaultMessage: "Could not reach the Zulip server."})
                    : error instanceof LoginProblem
                      ? error.message
                      : unknown_error(),
            ]);
        } finally {
            set_pending(false);
        }
        flush();
        if (errors().length > 0) {
            document.querySelector<HTMLElement>(`#${CSS.escape(options.retry_field_id)}`)?.focus();
        }
    }

    return {
        pending,
        errors,
        is_refused,
        on_submit(event) {
            event.preventDefault();
            // A password manager may fill in the form and submit it at
            // once.
            flush();
            if (!pending()) {
                void run(event.submitter);
            }
        },
    };
}
