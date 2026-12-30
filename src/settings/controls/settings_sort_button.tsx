// The button above a settings table without column headers, with a menu
// of what the table can be sorted by, and in which order.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";

import {IconButton} from "../../controls/icon_button.tsx";
import {$t} from "../../i18n.ts";
import {SortIcon} from "../../icons.tsx";
import {Popover} from "../../popovers/popover.tsx";
import {PopoverChoiceGroup} from "../../popovers/popover_choices.tsx";
import type {ColumnSort, SettingsTableColumn} from "../settings_table.tsx";
import {column_sorts} from "../settings_table.tsx";

type Order = NonNullable<ColumnSort["sorted"]>;

export function SettingsSortButton(props: {columns: readonly SettingsTableColumn[]}): JSX.Element {
    const [anchor, set_anchor] = createSignal<HTMLElement | undefined>(undefined);
    const sorts = createMemo(() => column_sorts(props.columns));
    const current = (): number => sorts().findIndex(({sort}) => sort.sorted !== undefined);
    return (
        <>
            <IconButton
                class="settings-sort-button"
                label={$t({defaultMessage: "Sort"})}
                icon={SortIcon}
                size="large"
                aria-haspopup="menu"
                aria-expanded={anchor() === undefined ? "false" : "true"}
                onClick={(event) => {
                    const button = event.currentTarget;
                    set_anchor((open) => (open === undefined ? button : undefined));
                }}
            />
            <Show when={anchor()}>
                {(button) => (
                    <Popover
                        anchor={button()}
                        placement="bottom-end"
                        label={$t({defaultMessage: "Sort"})}
                        role="menu"
                        class="settings-sort-menu"
                        focus_checked
                        on_close={() => {
                            set_anchor(undefined);
                        }}
                    >
                        <Show when={sorts().length > 1}>
                            <PopoverChoiceGroup
                                title={$t({defaultMessage: "Sort by"})}
                                choices={sorts().map(({label}, index) => ({value: index, label}))}
                                current={current()}
                                on_choose={(index) => {
                                    sorts()[index]?.sort.on_sort();
                                }}
                            />
                        </Show>
                        <PopoverChoiceGroup<Order | undefined>
                            title={$t({defaultMessage: "Order"})}
                            choices={[
                                {
                                    value: "ascending",
                                    label: $t({defaultMessage: "Ascending"}),
                                },
                                {
                                    value: "descending",
                                    label: $t({defaultMessage: "Descending"}),
                                },
                            ]}
                            current={sorts()[current()]?.sort.sorted}
                            // Sorting by the same again turns the order
                            // around.
                            on_choose={() => {
                                sorts()[current()]?.sort.on_sort();
                            }}
                        />
                    </Popover>
                )}
            </Show>
        </>
    );
}
