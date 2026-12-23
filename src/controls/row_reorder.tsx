// Rows that can be dragged into a new order, as the web app's
// SortableJS lists.

import type {JSX} from "@solidjs/web";
import {createEffect, createSignal} from "solid-js";

import {$t} from "../i18n.ts";

import {RowMoveHandle} from "./row_move_handle.tsx";

// The ids in their new order after moving one before or after
// another, or by a step with the keyboard.
export function move_id(ids: readonly number[], moved: number, target_index: number): number[] {
    const rest = ids.filter((id) => id !== moved);
    const index = Math.max(0, Math.min(target_index, rest.length));
    return [...rest.slice(0, index), moved, ...rest.slice(index)];
}

// The browser takes the focus from an element that moves in the page,
// as a row may that its handle moves with the keyboard. Returns what
// gives the focus back to such a handle once the order has changed.
export function create_moved_handle_focus(
    ids: () => readonly unknown[],
): (handle: HTMLButtonElement) => void {
    let moved_handle: HTMLButtonElement | undefined;
    createEffect(
        () => ids().join(","),
        () => {
            // Unless the user has gone elsewhere meanwhile.
            if (document.activeElement === document.body) {
                moved_handle?.focus();
            }
            moved_handle = undefined;
        },
    );
    return (handle) => {
        moved_handle = handle;
    };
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
    row_props: (id: number) => Pick<JSX.HTMLAttributes<HTMLElement>, "onDragOver" | "onDrop">;
    Handle: (props: {id: number; label: string}) => JSX.Element;
} {
    const [preview, set_preview] = createSignal<number[] | undefined>(undefined);
    const [dragged, set_dragged] = createSignal<number | undefined>(undefined);
    const order = (): readonly number[] => preview() ?? options.ids();

    const keep_focus = create_moved_handle_focus(options.ids);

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
                    // A row outside the order, such as a list's last
                    // empty one, stays where it is.
                    if (moving === id || !order().includes(id)) {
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
                <RowMoveHandle
                    draggable="true"
                    label={props.label}
                    tooltip={$t({defaultMessage: "Drag to reorder"})}
                    onDragStart={(event) => {
                        set_dragged(props.id);
                        set_preview([...options.ids()]);
                        const row = event.currentTarget.closest("tr, li");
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
                    on_move={(step, handle) => {
                        const ids = options.ids();
                        const target = ids.indexOf(props.id) + step;
                        if (target < 0 || target >= ids.length) {
                            return;
                        }
                        keep_focus(handle);
                        options.on_reorder(move_id(ids, props.id, target));
                    }}
                />
            );
        },
    };
}
