// Sorting of a settings table by a column, as zulip/zulip's
// list_widget.ts (Apache-2.0) sorts: a click on a column's header
// sorts by it, ascending, and a second click reverses the order.

import {createSignal} from "solid-js";

import {intl} from "../../i18n.ts";
import type {SettingsTableColumn} from "../settings_table.tsx";

export type SortDirection = "ascending" | "descending";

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
    const [state, set_state] = createSignal<{key: K; direction: SortDirection}>({
        key: initial_key,
        direction: initial_direction,
    });
    return {
        key: () => state().key,
        direction: () => state().direction,
        column: (key) => ({
            get sorted() {
                return state().key === key ? state().direction : undefined;
            },
            on_sort() {
                set_state((current) => ({
                    key,
                    direction:
                        current.key === key && current.direction === "ascending"
                            ? "descending"
                            : "ascending",
                }));
            },
        }),
        sort(rows, compare) {
            const {key, direction} = state();
            const sorted = rows.toSorted(compare[key]);
            return direction === "ascending" ? sorted : sorted.toReversed();
        },
    };
}

// Made again when the language changes.
let collator_locale = intl.locale;
let collator = new Intl.Collator(collator_locale, {sensitivity: "base", numeric: true});

export function compare_text(a: string, b: string): number {
    if (collator_locale !== intl.locale) {
        collator_locale = intl.locale;
        collator = new Intl.Collator(collator_locale, {sensitivity: "base", numeric: true});
    }
    return collator.compare(a, b);
}

export function compare_numbers(a: number, b: number): number {
    return a - b;
}
