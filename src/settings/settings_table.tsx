// The table of a settings list, such as users, bots or linkifiers.
// Sections render the rows;
// this gives the header, the sticky header row and the empty state.

import "./settings_table.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, onSettled, useContext} from "solid-js";

import {$t} from "../i18n.ts";
import {EmptyList} from "../views/empty_state.tsx";

import {keep_focus_in_rows} from "./removed_row_focus.ts";
import {SectionPageContext} from "./section_page.ts";
import {SettingsIcon} from "./settings_icons.tsx";

export type ColumnSort = {sorted: "ascending" | "descending" | undefined; on_sort: () => void};

export type SettingsTableColumn = {
    // Text, or an element such as the text with an icon.
    label: JSX.Element;
    // A column the table can sort by. sorted tells which way it is
    // sorted now, if by this column.
    sort?: ColumnSort;
    // More that the cells of the column show, and the table can sort
    // by.
    other_sorts?: readonly {label: string; sort: ColumnSort}[];
    class?: string;
};

// What the table can be sorted by, for a menu in place of its headers.
export function column_sorts(
    columns: readonly SettingsTableColumn[],
): {label: string; sort: ColumnSort}[] {
    return columns.flatMap(({label, sort, other_sorts}) => [
        ...(sort !== undefined && typeof label === "string" ? [{label, sort}] : []),
        ...(other_sorts ?? []),
    ]);
}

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

// Says that there are no rows, or none that match the filter.
export function SettingsTableEmpty(props: {children: JSX.Element}): JSX.Element {
    const page = useContext(SectionPageContext);
    return (
        <EmptyList
            icon={
                <Show when={page}>
                    {(current) => <SettingsIcon name={current().icon} class="app-icon" />}
                </Show>
            }
        >
            {props.children}
        </EmptyList>
    );
}

export function SettingsTable(props: {
    label: string;
    columns: readonly SettingsTableColumn[];
    // Whether the rows explain themselves, as those of RichRowCell do.
    // Only screen readers get the column headers then, and a
    // SettingsSortButton sorts the table.
    rich_rows?: boolean;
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
    const sorted_by = createMemo(() => {
        const sorts = column_sorts(props.columns);
        const index = sorts.findIndex(({sort}) => sort.sorted !== undefined);
        return `${index} ${sorts[index]?.sort.sorted ?? ""}`;
    });
    createEffect(sorted_by, scroll_to_start, {defer: true});
    onSettled(() => (wrapper === undefined ? undefined : keep_focus_in_rows(wrapper)));

    return (
        <div
            ref={(element) => {
                wrapper = element;
            }}
            class="settings-table-wrapper"
            data-lazy-scroller=""
        >
            <Show when={props.has_rows || props.is_loading === true}>
                <table
                    class={["settings-table", {"rich-rows": props.rich_rows === true}]}
                    aria-label={props.label}
                >
                    <thead class={{"visually-hidden": props.rich_rows === true}}>
                        <tr>
                            <For each={props.columns}>
                                {(column) => (
                                    <th
                                        class={["settings-table-header-cell", column.class]}
                                        scope="col"
                                        aria-sort={
                                            column.sort?.sorted ??
                                            column.other_sorts?.find(
                                                ({sort}) => sort.sorted !== undefined,
                                            )?.sort.sorted
                                        }
                                    >
                                        <Show
                                            when={
                                                props.rich_rows === true ? undefined : column.sort
                                            }
                                            fallback={column.label}
                                        >
                                            {(sort) => (
                                                <SortButton
                                                    label={column.label}
                                                    sort={sort()}
                                                    on_click={() => {
                                                        sort().on_sort();
                                                    }}
                                                />
                                            )}
                                        </Show>
                                        <Show when={props.rich_rows !== true}>
                                            <For each={column.other_sorts}>
                                                {(other) => (
                                                    <SortButton
                                                        label={other.label}
                                                        sort={other.sort}
                                                        on_click={() => {
                                                            other.sort.on_sort();
                                                        }}
                                                    />
                                                )}
                                            </For>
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
                        <SettingsTableEmpty>
                            {props.empty_message ?? $t({defaultMessage: "None."})}
                        </SettingsTableEmpty>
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
