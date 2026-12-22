// The parts of a settings list, such as the linkifiers or custom
// emoji, in the look of the "Tidy" settings redesign: the intro text,
// the header row with the list's title, buttons and filter, the icon
// buttons of a row, and rows that can be dragged into a new order,
// as the web app's SortableJS lists.

import "./settings_list.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal} from "solid-js";

import {$t} from "../../i18n.ts";
import type {SettingsTableColumn} from "../settings_table.tsx";

import {GripIcon} from "./settings_list_icons.tsx";

// A paragraph of a section's intro. Adjacent ones draw one box.
export function SettingsListIntro(props: {children: JSX.Element; class?: string}): JSX.Element {
    return <p class={["settings-list-intro", props.class]}>{props.children}</p>;
}

// The title of a list, with its buttons and filter at the right.
export function SettingsListHeader(props: {title: string; children?: JSX.Element}): JSX.Element {
    return (
        <div class="settings-list-header">
            <h3 class="settings-list-title">{props.title}</h3>
            <Show when={props.children}>
                <div class="settings-list-header-controls">{props.children}</div>
            </Show>
        </div>
    );
}

// A square button with an icon, such as a row's delete button.
export function SettingsIconButton(props: {
    label: string;
    icon: (props: {class: string}) => JSX.Element;
    variant?: "neutral" | "danger";
    disabled?: boolean;
    class?: string;
    on_click: () => void;
}): JSX.Element {
    return (
        <button
            type="button"
            class={[
                "settings-icon-button",
                {"settings-icon-button-danger": props.variant === "danger"},
                props.class,
            ]}
            aria-label={props.label}
            data-tooltip={props.label}
            disabled={props.disabled}
            onClick={() => {
                props.on_click();
            }}
        >
            {props.icon({class: "settings-icon-button-icon"})}
        </button>
    );
}

// The ids in their new order after moving one before or after
// another, or by a step with the keyboard.
export function move_id(ids: readonly number[], moved: number, target_index: number): number[] {
    const rest = ids.filter((id) => id !== moved);
    const index = Math.max(0, Math.min(target_index, rest.length));
    return [...rest.slice(0, index), moved, ...rest.slice(index)];
}

// Drag-and-drop reordering of a list's rows. A row is dragged by its
// handle; the handle also moves its row with the up and down arrow
// keys. While a row is dragged, order() is the order shown; on drop,
// on_reorder gets the new order, which the server's event then
// confirms.
export function create_row_reorder(options: {
    ids: () => readonly number[];
    on_reorder: (ids: number[]) => void;
}): {
    order: () => readonly number[];
    dragged: () => number | undefined;
    row_props: (id: number) => JSX.HTMLAttributes<HTMLTableRowElement>;
    Handle: (props: {id: number; label: string}) => JSX.Element;
} {
    const [preview, set_preview] = createSignal<number[] | undefined>(undefined);
    const [dragged, set_dragged] = createSignal<number | undefined>(undefined);
    const order = (): readonly number[] => preview() ?? options.ids();

    const finish = (): void => {
        const moved = preview();
        set_preview(undefined);
        set_dragged(undefined);
        if (moved !== undefined && moved.join(",") !== options.ids().join(",")) {
            options.on_reorder(moved);
        }
    };

    return {
        order,
        dragged,
        row_props(id) {
            return {
                onDragOver(event) {
                    const moving = dragged();
                    if (moving === undefined) {
                        return;
                    }
                    event.preventDefault();
                    if (moving === id) {
                        return;
                    }
                    const rect = event.currentTarget.getBoundingClientRect();
                    const after = event.clientY > rect.top + rect.height / 2;
                    const current = order().filter((item) => item !== moving);
                    const index = current.indexOf(id) + (after ? 1 : 0);
                    set_preview(move_id(order(), moving, index));
                },
                onDrop(event) {
                    event.preventDefault();
                    finish();
                },
            };
        },
        Handle(props) {
            return (
                <button
                    type="button"
                    class="settings-list-move-handle"
                    draggable="true"
                    aria-label={props.label}
                    data-tooltip={$t({defaultMessage: "Drag to reorder"})}
                    onDragStart={(event) => {
                        set_dragged(props.id);
                        set_preview([...options.ids()]);
                        const row = event.currentTarget.closest("tr");
                        if (event.dataTransfer !== null) {
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData("text/plain", String(props.id));
                            if (row !== null) {
                                event.dataTransfer.setDragImage(row, 16, 16);
                            }
                        }
                    }}
                    onDragEnd={() => {
                        // A drop outside the list keeps the old order.
                        if (dragged() !== undefined) {
                            set_preview(undefined);
                            set_dragged(undefined);
                        }
                    }}
                    onKeyDown={(event) => {
                        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
                            return;
                        }
                        event.preventDefault();
                        const ids = options.ids();
                        const index = ids.indexOf(props.id);
                        const target = event.key === "ArrowUp" ? index - 1 : index + 1;
                        if (target < 0 || target >= ids.length) {
                            return;
                        }
                        options.on_reorder(move_id(ids, props.id, target));
                    }}
                >
                    <GripIcon class="settings-list-move-icon" />
                </button>
            );
        },
    };
}

// Translated text with one kind of tag, such as "see the
// <z-link>help center</z-link>": pass tag_marker as the tag's value
// to $t, then give the result to TaggedText, which draws each tagged
// part with render.
const tag_mark = "\u{1}";

export function tag_marker(chunks: string[]): string {
    return `${tag_mark}${chunks.join("")}${tag_mark}`;
}

export function TaggedText(props: {
    text: string;
    render: (chunk: string) => JSX.Element;
}): JSX.Element {
    return (
        <For each={props.text.split(tag_mark)} keyed={false}>
            {(part, index) => (index % 2 === 1 ? props.render(part()) : part())}
        </For>
    );
}

// The sorting of a table by one of its columns, as the web app's
// ListWidget: a click on a column sorts by it, ascending, and a
// second click reverses it.
export function create_table_sort<Key extends string>(
    initial: Key,
): {
    key: () => Key;
    // 1 for ascending, -1 for descending, to multiply a comparison by.
    direction: () => 1 | -1;
    column: (key: Key) => NonNullable<SettingsTableColumn["sort"]>;
} {
    const [sort, set_sort] = createSignal({key: initial, ascending: true});
    return {
        key: () => sort().key,
        direction: () => (sort().ascending ? 1 : -1),
        column(key) {
            return {
                get sorted() {
                    if (sort().key !== key) {
                        return undefined;
                    }
                    return sort().ascending ? "ascending" : "descending";
                },
                on_sort() {
                    set_sort((current) => ({
                        key,
                        ascending: current.key !== key || !current.ascending,
                    }));
                },
            };
        },
    };
}
