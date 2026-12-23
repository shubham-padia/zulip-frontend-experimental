// What a dialog shows while its content loads, or could not be
// loaded.

import "./load_status.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";

import {Spinner} from "./spinner.tsx";

// It waits a moment, so that a quick answer does not flash it.
export function LoadingIndicator(): JSX.Element {
    return (
        <div class="loading-indicator" role="status">
            <Spinner />
            <span class="visually-hidden">{$t({defaultMessage: "Loading…"})}</span>
        </div>
    );
}

export function LoadError(props: {
    class?: string;
    message: string;
    // Such as the server's own words.
    detail?: string | undefined;
}): JSX.Element {
    return (
        <div class={["load-error", props.class]} role="alert">
            <p>{props.message}</p>
            <Show when={props.detail}>
                {(detail) => <p class="load-error-detail">{detail()}</p>}
            </Show>
        </div>
    );
}
