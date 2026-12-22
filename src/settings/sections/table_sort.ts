// Sorting of a settings table by its columns, as zulip/zulip's
// list_widget.ts (Apache-2.0) sorts: a click on a column's header
// sorts by it, ascending, and a second click reverses the order. Rows
// that are equal in that column stay sorted by the columns clicked
// before it, and a column clicked again later keeps its direction.

import {createSignal} from "solid-js";

import {intl} from "../../i18n.ts";
import type {SettingsTableColumn} from "../settings_table.tsx";

export type SortDirection = "ascending" | "descending";

type Applied<K extends string> = {key: K; direction: SortDirection};

const opposite_direction: Record<SortDirection, SortDirection> = {
    ascending: "descending",
    descending: "ascending",
};

export type TableSort<K extends string> = {
    key: () => K;
    direction: () => SortDirection;
    // The sort of a column header, for SettingsTable.
    column: (key: K) => NonNullable<SettingsTableColumn["sort"]>;
    // The rows, sorted by the current column.
    sort: <T>(rows: readonly T[], compare: Record<K, (a: T, b: T) => number>) => T[];
};

export function create_table_sort<K extends string>(
    initial_key: K,
    initial_direction: SortDirection = "ascending",
): TableSort<K> {
    // The columns the table was sorted by, the current one first.
    const [applied, set_applied] = createSignal<readonly [Applied<K>, ...(readonly Applied<K>[])]>([
        {key: initial_key, direction: initial_direction},
    ]);
    const current = (): Applied<K> => applied()[0];
    return {
        key: () => current().key,
        direction: () => current().direction,
        column: (key) => ({
            get sorted() {
                return current().key === key ? current().direction : undefined;
            },
            on_sort() {
                set_applied((columns) => {
                    const direction =
                        columns.find((column) => column.key === key)?.direction ?? "ascending";
                    return [
                        {
                            key,
                            direction:
                                columns[0].key === key ? opposite_direction[direction] : direction,
                        },
                        ...columns.filter((column) => column.key !== key),
                    ];
                });
            },
        }),
        sort(rows, compare) {
            const columns = applied();
            return rows.toSorted((a, b) => {
                for (const {key, direction} of columns) {
                    const order = compare[key](a, b);
                    if (order !== 0) {
                        return direction === "ascending" ? order : -order;
                    }
                }
                return 0;
            });
        },
    };
}

const collator = new Intl.Collator(intl.locale, {sensitivity: "base", numeric: true});

export function compare_text(a: string, b: string): number {
    return collator.compare(a, b);
}

export function compare_numbers(a: number, b: number): number {
    return a - b;
}
