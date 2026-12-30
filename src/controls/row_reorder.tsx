// Rows that can be dragged into a new order, as the web app's
// SortableJS lists.

import type {JSX} from "@solidjs/web";
import {createEffect, createMemo, createSignal, onCleanup} from "solid-js";

import {$t} from "../i18n.ts";

import {RowMoveHandle} from "./row_move_handle.tsx";

// The ids in their new order after moving one before or after
// another, or by a step with the keyboard.
export function move_id<Id>(ids: readonly Id[], moved: Id, target_index: number): Id[] {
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

type RowReorder<Id> = {
    // The order to show the rows in.
    order: () => readonly Id[];
    row_props: (id: Id) => {
        // For the row's look, in row_move_handle.css.
        "data-movable-row": "" | "dragged";
        onDragOver: (event: DragEvent & {currentTarget: HTMLElement}) => void;
    };
    // What makes more of a row than its handle start a drag.
    drag_props: (
        id: Id,
    ) => Pick<JSX.HTMLAttributes<HTMLElement>, "draggable" | "onDragStart" | "onDragEnd">;
    Handle: (props: {id: Id; label: string}) => JSX.Element;
};

// The row that is dragged shows where it would land, so the browser's
// own picture of it under the pointer would be a second one.
const TRANSPARENT_PIXEL =
    "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

// Whether the pointer is in the half of the row that is next to the
// row after it.
function is_past_middle(event: MouseEvent, row: HTMLElement, is_horizontal: boolean): boolean {
    const rect = row.getBoundingClientRect();
    if (!is_horizontal) {
        return event.clientY > rect.top + rect.height / 2;
    }
    const is_right_half = event.clientX > rect.left + rect.width / 2;
    return row.matches(":dir(rtl)") ? !is_right_half : is_right_half;
}

// Drag-and-drop reordering of a list's rows. A row is dragged by its
// handle; the handle also moves its row with the up and down arrow
// keys. on_reorder gets the new order, which shows until the ids
// change, as with the server's event, or until on_reorder tells that
// it was not saved.
export function create_row_reorder<Id extends number | string>(options: {
    ids: () => readonly Id[];
    // Whether the rows are side by side now, as in a strip on a phone.
    is_horizontal?: () => boolean;
    on_reorder: (ids: Id[]) => boolean | Promise<boolean>;
}): RowReorder<Id> {
    const ids_text = createMemo(() => options.ids().join(","));
    const [new_order, set_new_order] = createSignal<readonly Id[] | undefined>(() => {
        ids_text();
        return undefined;
    });
    const [dragged_id, set_dragged] = createSignal<Id | undefined>(undefined);
    // The browser does not tell when the drag of a removed row ends,
    // such as when someone else deleted what it shows.
    const dragged = (): Id | undefined => options.ids().find((id) => id === dragged_id());
    const order = (): readonly Id[] => new_order() ?? options.ids();

    // A picture has to be loaded before the drag starts.
    const no_picture = new Image();
    no_picture.src = TRANSPARENT_PIXEL;

    const keep_focus = create_moved_handle_focus(order);

    async function save(moved: Id[]): Promise<void> {
        set_new_order(moved);
        if (!(await options.on_reorder(moved)) && new_order() === moved) {
            set_new_order(undefined);
        }
    }

    // Rows can have gaps between them, and move while the pointer stands
    // still, so the whole list takes the drop.
    let stop_listening: (() => void) | undefined;
    function listen_for_drop(list: HTMLElement): void {
        const on_dragover = (event: Event): void => {
            if (dragged() !== undefined) {
                event.preventDefault();
            }
        };
        const on_drop = (event: Event): void => {
            event.preventDefault();
            stop_listening?.();
            set_dragged(undefined);
            const moved = new_order();
            if (moved !== undefined && moved.join(",") !== ids_text()) {
                void save([...moved]);
            }
        };
        list.addEventListener("dragover", on_dragover);
        list.addEventListener("drop", on_drop);
        stop_listening = () => {
            list.removeEventListener("dragover", on_dragover);
            list.removeEventListener("drop", on_drop);
        };
    }
    onCleanup(() => {
        stop_listening?.();
    });

    const drag_props: RowReorder<Id>["drag_props"] = (id) => ({
        draggable: "true",
        onDragStart(event) {
            set_dragged(() => id);
            stop_listening?.();
            const list = event.currentTarget.closest("[data-movable-row]")?.parentElement;
            if (list !== null && list !== undefined) {
                listen_for_drop(list);
            }
            if (event.dataTransfer !== null) {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", String(id));
                event.dataTransfer.setDragImage(no_picture, 0, 0);
            }
        },
        onDragEnd() {
            stop_listening?.();
            // A drop outside the list keeps the old order.
            if (dragged_id() !== undefined) {
                set_new_order(undefined);
                set_dragged(undefined);
            }
        },
    });

    return {
        order,
        drag_props,
        row_props(id) {
            return {
                "data-movable-row": dragged() === id ? "dragged" : "",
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
                    const after = is_past_middle(
                        event,
                        event.currentTarget,
                        options.is_horizontal?.() === true,
                    );
                    const current = order().filter((item) => item !== moving);
                    const index = current.indexOf(id) + (after ? 1 : 0);
                    set_new_order(move_id(order(), moving, index));
                },
            };
        },
        Handle(props) {
            return (
                <RowMoveHandle
                    {...drag_props(props.id)}
                    label={props.label}
                    tooltip={$t({defaultMessage: "Drag to reorder"})}
                    on_move={(step, handle) => {
                        const ids = order();
                        const target = ids.indexOf(props.id) + step;
                        if (target < 0 || target >= ids.length) {
                            return;
                        }
                        keep_focus(handle);
                        void save(move_id(ids, props.id, target));
                    }}
                />
            );
        },
    };
}
