// A request of the group settings that a button sends, with its error
// shown beside it.

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {error_text} from "../api/error_text.ts";

// Runs a request, keeping its error to show, and whether it runs.
export function create_request(): {
    pending: () => boolean;
    error: () => string | undefined;
    set_error: (error: string | undefined) => void;
    run: (request: () => Promise<void>) => Promise<boolean>;
} {
    const [pending, set_pending] = createSignal(false);
    const [error, set_error] = createSignal<string>();
    return {
        pending,
        error,
        set_error,
        async run(request) {
            set_pending(true);
            set_error(undefined);
            try {
                await request();
                return true;
            } catch (request_error) {
                set_error(error_text(request_error));
                return false;
            } finally {
                set_pending(false);
            }
        },
    };
}

export function RequestError(props: {error: string | undefined}): JSX.Element {
    return (
        <Show when={props.error}>
            {(message) => (
                <p class="channels-overlay-error group-settings-error" role="alert">
                    {message()}
                </p>
            )}
        </Show>
    );
}
