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
    on_submit: (event: SubmitEvent) => void;
};

// The server's errors, or one for when it gave none.
export function refusal_errors(errors: string[]): string[] {
    return errors.length > 0 ? errors : [unknown_error()];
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

    async function run(submitter: HTMLElement | null): Promise<void> {
        set_pending(true);
        set_errors([]);
        try {
            set_errors(await options.submit(submitter));
        } catch (error) {
            set_errors([
                // fetch() rejects with a TypeError when the network
                // fails.
                error instanceof TypeError
                    ? $t({defaultMessage: "Could not reach the Zulip server."})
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
