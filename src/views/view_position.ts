// Where the user was in Inbox and Recent conversations, so that going
// back to a view shows the same place, as the web app's
// inbox_ui.save_inbox_view_state and recent_view_ui's
// last_scroll_offset and last_visited_topic: how far it was scrolled
// and the row that was focused. It lasts as long as the page.

import type {Accessor} from "solid-js";
import {createEffect} from "solid-js";

import {is_touch_screen} from "../layout/media_query.ts";
import type {AppState} from "../state/types.ts";

import {columns_of, focus_row, navigable_rows} from "./grid_navigation.ts";
import {draw_rows_near} from "./lazy_rows.tsx";

type RowPosition = {
    // What the row is of, as row_name gives it.
    name: string;
    index: number;
    column: number;
};

type ViewPosition = {scroll_top: number; row: RowPosition | undefined};

export type ViewPositionTracker = {
    // The row that the focus is on, or was on last, for the arrow keys
    // to go back to from the view's search and filters.
    last_row: () => HTMLElement | undefined;
};

const positions_by_state = new WeakMap<AppState, Map<string, ViewPosition>>();

function kept_positions(state: AppState): Map<string, ViewPosition> {
    let positions = positions_by_state.get(state);
    if (positions === undefined) {
        positions = new Map();
        positions_by_state.set(state, positions);
    }
    return positions;
}

// Names what a row is of: a topic, a direct message conversation, or
// for a header, the section that it folds.
function row_name(row: HTMLElement): string {
    const {channelId = "", topic, userIds} = row.dataset;
    if (topic !== undefined) {
        return `topic:${channelId}:${topic.toLowerCase()}`;
    }
    if (userIds !== undefined) {
        return `dm:${userIds}`;
    }
    const section = row.querySelector("[aria-controls]")?.getAttribute("aria-controls");
    return `section:${section ?? ""}`;
}

// As the web app's max_focus_shift: a row that moved further than
// this would take the user far from where they were.
const MAX_ROW_SHIFT = 10;

// The row at a position, or if it is gone or went far, the one that
// is now in its place.
function row_at(rows: HTMLElement[], position: RowPosition): HTMLElement | undefined {
    const index = rows.findIndex((row) => row_name(row) === position.name);
    if (index !== -1 && Math.abs(index - position.index) <= MAX_ROW_SHIFT) {
        return rows[index];
    }
    return rows[Math.min(position.index, rows.length - 1)];
}

// Whether the view may take the focus: not from what the user types
// in, or from an open menu or dialog. A finger has no use for the
// focus, whose ring would only mark a row that nobody chose.
function may_take_focus(): boolean {
    if (is_touch_screen()) {
        return false;
    }
    const active = document.activeElement;
    return !(
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        (active !== null && active.closest("dialog, [popover]") !== null)
    );
}

// Focuses the view's first row once it is ready, as the web app's
// revive_current_focus: only while the user is not writing a message
// and has the focus nowhere outside the view, such as on a sidebar.
export function use_first_row_focus(options: {
    ready: Accessor<boolean>;
    is_composing: () => boolean;
    view: () => HTMLElement | undefined;
}): void {
    createEffect(options.ready, (ready) => {
        const view = options.view();
        if (!ready || view === undefined || options.is_composing() || !may_take_focus()) {
            return;
        }
        const active = document.activeElement;
        if (active !== null && active !== document.body) {
            return;
        }
        const first = navigable_rows(view)[0];
        if (first !== undefined) {
            focus_row(first, {scroll: false});
        }
    });
}

// The first row that starts in the lower half of the view, or the
// last one, as find_first_row_index_at_or_below its center.
function middle_row(view: HTMLElement, rows: HTMLElement[]): HTMLElement | undefined {
    const {top, bottom} = view.getBoundingClientRect();
    const center = (top + bottom) / 2;
    return rows.find((row) => row.getBoundingClientRect().bottom >= center) ?? rows.at(-1);
}

// Keeps the position of the view named by the accessor while the
// calling component is mounted, and goes back to it when it mounts.
export function use_view_position(options: {
    state: AppState;
    // The view's name, which for the topics of a channel changes with
    // the channel.
    name: Accessor<string>;
    search: Accessor<string>;
    view: () => HTMLElement | undefined;
}): ViewPositionTracker {
    const positions = kept_positions(options.state);
    let scroll_top = 0;
    let focused: {row: HTMLElement; position: RowPosition} | undefined;
    let before_search: ViewPosition | undefined;

    function current_position(): ViewPosition {
        return {scroll_top, row: focused?.position};
    }

    function on_focusin(event: FocusEvent): void {
        const view = options.view();
        const element = event.target;
        if (view === undefined || !(element instanceof HTMLElement)) {
            return;
        }
        const row = element.closest<HTMLElement>("[data-nav-row]");
        // The search and the filters leave the row to go back to.
        if (row !== null) {
            focused = {
                row,
                position: {
                    name: row_name(row),
                    index: navigable_rows(view).indexOf(row),
                    column: Math.max(0, columns_of(row).indexOf(element)),
                },
            };
        }
    }

    // As the web app's move_focus_to_visible_area: scrolling the
    // focused row away moves the focus to the middle of the view, so
    // that the arrow keys go on from what the user sees.
    let scroll_frame: number | undefined;
    function on_scroll(): void {
        const view = options.view();
        if (view === undefined) {
            return;
        }
        scroll_top = view.scrollTop;
        scroll_frame ??= requestAnimationFrame(() => {
            scroll_frame = undefined;
            const active = document.activeElement;
            const row = active?.closest<HTMLElement>("[data-nav-row]") ?? null;
            if (row === null || !view.contains(row)) {
                return;
            }
            const screen = view.getBoundingClientRect();
            const place = row.getBoundingClientRect();
            if (place.bottom <= screen.top || place.top >= screen.bottom) {
                draw_rows_near(view, view, 0);
                const target = middle_row(view, navigable_rows(view));
                if (target !== undefined) {
                    focus_row(target, {column: focused?.position.column, scroll: false});
                }
            }
        });
    }

    function go_to(position: ViewPosition, focus: boolean): void {
        const view = options.view();
        if (view === undefined) {
            return;
        }
        view.scrollTop = position.scroll_top;
        scroll_top = view.scrollTop;
        if (position.row === undefined) {
            return;
        }
        draw_rows_near(view, view, 0);
        const row = row_at(navigable_rows(view), position.row);
        if (row === undefined) {
            return;
        }
        focused = {row, position: position.row};
        if (focus && may_take_focus()) {
            focus_row(row, {column: position.row.column, scroll: false});
        }
    }

    createEffect(options.name, (name, previous_name) => {
        const view = options.view();
        focused = undefined;
        before_search = undefined;
        const position = positions.get(name);
        if (position !== undefined) {
            go_to(position, true);
        } else if (previous_name !== undefined) {
            go_to({scroll_top: 0, row: undefined}, false);
        }
        view?.addEventListener("focusin", on_focusin);
        view?.addEventListener("scroll", on_scroll);
        return () => {
            view?.removeEventListener("focusin", on_focusin);
            view?.removeEventListener("scroll", on_scroll);
            if (scroll_frame !== undefined) {
                cancelAnimationFrame(scroll_frame);
                scroll_frame = undefined;
            }
            positions.set(name, current_position());
        };
    });

    // As the web app, a search starts at the top, and clearing it goes
    // back to where the user was before it.
    createEffect(
        () => ({name: options.name(), search: options.search()}),
        ({name, search}, previous) => {
            if (previous?.name !== name || previous.search === search) {
                return;
            }
            if (search !== "") {
                if (previous.search === "") {
                    before_search = current_position();
                }
                focused = undefined;
                go_to({scroll_top: 0, row: undefined}, false);
                return;
            }
            const position = before_search;
            before_search = undefined;
            if (position !== undefined) {
                go_to(position, false);
            }
        },
    );

    return {
        last_row: () => (focused?.row.isConnected === true ? focused.row : undefined),
    };
}

// A value of a view, such as what is typed in its search, that lasts
// as long as the page, over the view's going and coming.
export type KeptValue<T> = {
    get: (state: AppState) => T;
    set: (state: AppState, value: T) => void;
};

export function create_kept_value<T>(initial: T): KeptValue<T> {
    const values = new WeakMap<AppState, {value: T}>();
    return {
        get: (state) => (values.get(state) ?? {value: initial}).value,
        set(state, value) {
            values.set(state, {value});
        },
    };
}
