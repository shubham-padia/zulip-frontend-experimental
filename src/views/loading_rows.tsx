// The shapes of a list's rows, where the rows will be, until they
// arrive.

import "./loading_placeholder.css";
import "./loading_rows.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t} from "../i18n.ts";

// The width of each name.
const NAME_WIDTHS: readonly string[] = ["46%", "62%", "38%", "54%", "70%", "42%"];

export function LoadingRows(props: {
    class: string;
    // Gives a row the height and the place of the list's own.
    row_class: string;
    // Whether the rows start with a person's picture.
    pictures?: boolean;
}): JSX.Element {
    return (
        <div class={["loading-placeholder", props.class]} role="status">
            <span class="visually-hidden">{$t({defaultMessage: "Loading…"})}</span>
            <For each={NAME_WIDTHS}>
                {(width) => (
                    <div
                        class={["loading-row loading-placeholder-item", props.row_class]}
                        aria-hidden="true"
                    >
                        <Show when={props.pictures === true}>
                            <span class="loading-row-picture" />
                        </Show>
                        <span class="loading-placeholder-line" style={{width}} />
                    </div>
                )}
            </For>
        </div>
    );
}
