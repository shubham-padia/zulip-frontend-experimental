// The table of a settings list, such as users, bots or linkifiers.
// Sections render the rows;
// this gives the header, the sticky header row and the empty state.

import "./settings_table.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, useContext} from "solid-js";

import {$t} from "../i18n.ts";
import {EmptyStateIcon} from "../views/empty_state.tsx";

import {SectionPageContext} from "./section_page.ts";
import {SettingsIcon} from "./settings_icons.tsx";

type ColumnSort = {sorted: "ascending" | "descending" | undefined; on_sort: () => void};

export type SettingsTableColumn = {
    // Text, or an element such as the text with an icon.
    label: JSX.Element;
    // A column the table can sort by. sorted tells which way it is
    // sorted now, if by this column.
    sort?: ColumnSort;
    // More that the cells of the column show, and the table can sort
    // by.
    second_sort?: {label: string; sort: ColumnSort} | undefined;
    class?: string;
};

function SortButton(props: {
    label: JSX.Element;
    sort: ColumnSort;
    on_click: () => void;
}): JSX.Element {
    return (
        <button type="button" class="settings-table-sort-button" onClick={props.on_click}>
            {props.label}
            <Show when={props.sort.sorted}>
                {(sorted) => <span aria-hidden="true">{sorted() === "ascending" ? "↑" : "↓"}</span>}
            </Show>
        </button>
    );
}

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
    const page = useContext(SectionPageContext);
    let wrapper: HTMLDivElement | undefined;
    const scroll_to_start = (): void => {
        if (wrapper !== undefined) {
            wrapper.scrollTop = 0;
        }
    };
    const sort_by = (sort: ColumnSort): void => {
        sort.on_sort();
        scroll_to_start();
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
            <Show when={props.has_rows || props.is_loading === true}>
                <table class="settings-table" aria-label={props.label}>
                    <thead>
                        <tr>
                            <For each={props.columns}>
                                {(column) => (
                                    <th
                                        class={["settings-table-header-cell", column.class]}
                                        scope="col"
                                        aria-sort={
                                            column.sort?.sorted ?? column.second_sort?.sort.sorted
                                        }
                                    >
                                        <Show when={column.sort} fallback={column.label}>
                                            {(sort) => (
                                                <SortButton
                                                    label={column.label}
                                                    sort={sort()}
                                                    on_click={() => {
                                                        sort_by(sort());
                                                    }}
                                                />
                                            )}
                                        </Show>
                                        <Show when={column.second_sort}>
                                            {(second) => (
                                                <SortButton
                                                    label={second().label}
                                                    sort={second().sort}
                                                    on_click={() => {
                                                        sort_by(second().sort);
                                                    }}
                                                />
                                            )}
                                        </Show>
                                    </th>
                                )}
                            </For>
                        </tr>
                    </thead>
                    <tbody>{props.children}</tbody>
                </table>
            </Show>
            <Show
                when={props.is_loading === true}
                fallback={
                    <Show when={!props.has_rows}>
                        <div class="settings-table-empty">
                            <Show when={page}>
                                {(current) => (
                                    <EmptyStateIcon
                                        icon={
                                            <SettingsIcon name={current().icon} class="app-icon" />
                                        }
                                    />
                                )}
                            </Show>
                            <p class="settings-empty-state">
                                {props.empty_message ?? $t({defaultMessage: "None."})}
                            </p>
                        </div>
                    </Show>
                }
            >
                <p class="settings-empty-state" role="status">
                    {$t({defaultMessage: "Loading…"})}
                </p>
            </Show>
        </div>
    );
}
