// The table of a settings list, such as users, bots or linkifiers,
// in the redesign's "soft zebra" style. Sections render the rows;
// this gives the header, the sticky header row and the empty state.

import "./settings_table.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect} from "solid-js";

import {$t} from "../i18n.ts";

export type SettingsTableColumn = {
    // Text, or an element such as the text with an icon.
    label: JSX.Element;
    // A column the table can sort by. sorted tells which way it is
    // sorted now, if by this column.
    sort?: {sorted: "ascending" | "descending" | undefined; on_sort: () => void};
    class?: string;
};

export function SettingsTable(props: {
    label: string;
    columns: readonly SettingsTableColumn[];
    // What the rows are filtered by. A new filter, like a new order,
    // starts from the first row.
    filter?: string;
    // Whether there are rows; without, the empty message shows.
    has_rows: boolean;
    empty_message?: string;
    // While the rows are being fetched, the table says so.
    is_loading?: boolean;
    children: JSX.Element;
}): JSX.Element {
    let wrapper: HTMLDivElement | undefined;
    const scroll_to_start = (): void => {
        if (wrapper !== undefined) {
            wrapper.scrollTop = 0;
        }
    };
    createEffect(() => props.filter, scroll_to_start, {defer: true});

    return (
        <div
            ref={(element) => {
                wrapper = element;
            }}
            class="settings-table-wrapper"
            data-lazy-scroller=""
        >
            <table class="settings-table" aria-label={props.label}>
                <thead>
                    <tr>
                        <For each={props.columns}>
                            {(column) => (
                                <th
                                    class={["settings-table-header-cell", column.class]}
                                    scope="col"
                                    aria-sort={column.sort?.sorted}
                                >
                                    <Show when={column.sort} fallback={column.label}>
                                        {(sort) => (
                                            <button
                                                type="button"
                                                class="settings-table-sort-button"
                                                onClick={() => {
                                                    sort().on_sort();
                                                    scroll_to_start();
                                                }}
                                            >
                                                {column.label}
                                                <Show when={sort().sorted}>
                                                    {(sorted) => (
                                                        <span aria-hidden="true">
                                                            {sorted() === "ascending" ? "↑" : "↓"}
                                                        </span>
                                                    )}
                                                </Show>
                                            </button>
                                        )}
                                    </Show>
                                </th>
                            )}
                        </For>
                    </tr>
                </thead>
                <tbody>{props.children}</tbody>
            </table>
            <Show when={props.is_loading === true || !props.has_rows}>
                <p
                    class="settings-empty-state"
                    role={props.is_loading === true ? "status" : undefined}
                >
                    {props.is_loading === true
                        ? $t({defaultMessage: "Loading…"})
                        : (props.empty_message ?? $t({defaultMessage: "None."}))}
                </p>
            </Show>
        </div>
    );
}
