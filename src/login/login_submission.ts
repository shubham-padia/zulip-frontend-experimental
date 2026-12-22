// Submitting one of the forms for logging in: one request at a time,
// with the server's errors, or one for a request that failed.

import type {Accessor} from "solid-js";
import {createSignal, flush} from "solid-js";

import {$t} from "../i18n.ts";

export type LoginSubmission = {
    pending: Accessor<boolean>;
    errors: Accessor<string[]>;
    on_submit: (event: SubmitEvent) => void;
};

// submit resolves to the errors to show, if any.
export function create_login_submission(submit: () => Promise<string[]>): LoginSubmission {
    const [pending, set_pending] = createSignal(false);
    const [errors, set_errors] = createSignal<string[]>([]);

    async function run(): Promise<void> {
        set_pending(true);
        set_errors([]);
        try {
            set_errors(await submit());
        } catch (error) {
            set_errors([
                // fetch() rejects with a TypeError when the network
                // fails.
                error instanceof TypeError
                    ? $t({defaultMessage: "Could not reach the Zulip server."})
                    : $t({defaultMessage: "Something went wrong. Please try again."}),
            ]);
        } finally {
            set_pending(false);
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
                void run();
            }
        },
    };
}
