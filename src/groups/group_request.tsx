// The error of a request that the group settings sent, beside the
// button that sent it.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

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
