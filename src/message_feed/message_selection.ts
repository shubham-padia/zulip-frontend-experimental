// The selected message of the message feed, Zulip's "pointer": the
// message that keyboard shortcuts such as r act on. Adapted from
// zulip/zulip's web/src/message_list_data.ts, navigate.ts and
// message_viewport.ts (Apache-2.0). See
// https://zulip.readthedocs.io/en/latest/subsystems/pointer.html.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import type {AppState} from "../state/types.ts";

// The id in a narrow's sorted message ids closest to an id, such as
// one that was deleted or moved away, as Zulip's closest_id: the
// later one of two that are equally close.
export function closest_message_id(ids: readonly number[], id: number): number | undefined {
    let closest: number | undefined;
    for (const candidate of ids) {
        if (closest === undefined || Math.abs(candidate - id) <= Math.abs(closest - id)) {
            closest = candidate;
        }
    }
    return closest;
}

// The message after or before the selected one, or undefined at the
// end.
export function adjacent_message_id(
    ids: readonly number[],
    selected_id: number,
    direction: 1 | -1,
): number | undefined {
    const index = ids.indexOf(selected_id);
    return index === -1 ? undefined : ids[index + direction];
}

// The messages the user read by moving the selection from one
// message to another, as Zulip's message_scroll.ts: those it moved
// past going down, and the one it reached if that is the last.
// Moving up reads none.
export function passed_message_ids(
    ids: readonly number[],
    previous_id: number | undefined,
    new_id: number,
): number[] {
    if (previous_id === undefined || new_id <= previous_id) {
        return [];
    }
    const passed = ids.filter((id) => id >= previous_id && id < new_id);
    if (new_id === ids.at(-1)) {
        passed.push(new_id);
    }
    return passed;
}

// The selected message after the narrow's messages change: the same
// one while it is there, else the closest one. A narrow that gets its
// first messages selects its newest one, where the feed opens.
export function updated_selection(
    ids: readonly number[],
    selected_id: number | undefined,
): number | undefined {
    if (selected_id === undefined) {
        return ids.at(-1);
    }
    return ids.includes(selected_id) ? selected_id : closest_message_id(ids, selected_id);
}

// The part of the feed the user sees, in the coordinates of the
// window: below the sticky recipient header, and above the compose
// box.
export type VisibleArea = {top: number; bottom: number};

export type RowBox = {top: number; height: number};

// Whether a message is too tall to read with the arrow keys alone,
// which then page through it, as Zulip's navigate.is_long_message.
export function is_long_message(row: RowBox, area: VisibleArea): boolean {
    return row.height >= 0.5 * (area.bottom - area.top);
}

// How far to scroll to show a newly selected message, as Zulip's
// recenter_view: one above the visible area moves to the middle, one
// below it to a seventh of the way down, and a tall one shows as much
// of itself as fits, from its top. 0 when it is in view.
export function recenter_scroll_delta(row: RowBox, area: VisibleArea): number {
    const visible_height = area.bottom - area.top;
    let ratio: number;
    if (row.top < area.top) {
        ratio = 1 / 2;
    } else if (row.top + row.height > area.bottom) {
        ratio = 1 / 7;
    } else {
        return 0;
    }
    let how_far_down = visible_height * ratio;
    if (how_far_down + row.height > visible_height) {
        how_far_down = Math.max(0, visible_height - row.height);
    }
    return row.top - (area.top + how_far_down);
}

// How far a feed at its bottom scrolls to show what was added below,
// as Zulip's _maybe_autoscroll: all of it, unless that would take the
// selected message off the top of the screen, so that nothing passes
// by unread while the user is not looking.
export function autoscroll_distance(options: {
    // How far the end is below the screen.
    below: number;
    selected_top: number | undefined;
    area: VisibleArea;
}): number {
    const room =
        options.selected_top === undefined
            ? 0
            : Math.max(0, Math.floor(options.selected_top - options.area.top));
    return Math.min(Math.ceil(options.below), room);
}

// How far Page Up and Page Down scroll: a page, less a little, so
// that the reader sees where they were, as Zulip's
// amount_to_paginate.
export function page_scroll_amount(area: VisibleArea): number {
    const overlap = 55;
    return Math.max(1, area.bottom - area.top - overlap);
}

export type RenderedRow = {id: number; top: number; height: number};

// The message to select so that the selection stays on screen after
// the user scrolled, as Zulip's keep_pointer_in_view: the first
// message far enough down when the selected one went out of view at
// the top, or the last one far enough up when it went out at the
// bottom. Returns undefined to keep the selection. The rows are the
// rendered ones, in order.
export function selection_in_view(
    rows: readonly RenderedRow[],
    selected_id: number,
    area: VisibleArea,
    edges: {at_top: boolean; at_bottom: boolean},
): number | undefined {
    const visible_height = area.bottom - area.top;
    const top_threshold = area.top + visible_height / 10;
    const bottom_threshold = area.top + (visible_height * 9) / 10;
    const far_enough_down = (row: RenderedRow): boolean =>
        edges.at_top || row.top >= area.top || row.top + row.height >= top_threshold;
    const far_enough_up = (row: RenderedRow): boolean =>
        edges.at_bottom || row.top <= bottom_threshold;

    const index = rows.findIndex((row) => row.id === selected_id);
    if (index === -1) {
        // The selected row is not rendered, so it is far out of view:
        // above the rendered rows if older than them.
        const first = rows[0];
        if (first === undefined) {
            return undefined;
        }
        const going_down = selected_id < first.id;
        const candidates = going_down ? rows : rows.toReversed();
        const in_view = going_down ? far_enough_down : far_enough_up;
        return (candidates.find((row) => in_view(row)) ?? candidates.at(-1))?.id;
    }
    const selected = rows[index]!;
    if (!far_enough_down(selected)) {
        const later = rows.slice(index + 1);
        return (later.find((row) => far_enough_down(row)) ?? later.at(-1))?.id;
    }
    if (!far_enough_up(selected)) {
        const earlier = rows.slice(0, index).toReversed();
        return (earlier.find((row) => far_enough_up(row)) ?? earlier.at(-1))?.id;
    }
    return undefined;
}

export type FeedSelection = {
    // The selected message of the feed on screen, if it has messages.
    // Reactive, so it shows a change only after a flush.
    selected_id: Accessor<number | undefined>;
    // The same, at once, for logic that reads its own writes.
    current_id: () => number | undefined;
    set_selected_id: (id: number | undefined) => void;
    // A feed takes the selection when it mounts, and gives it up,
    // clearing it, when it goes. A feed that goes after the next one
    // mounted, as when the narrow changes, leaves the next one's
    // selection alone.
    // It passes how it marks a message as read, where it may.
    take: (read?: (message_id: number) => void) => symbol;
    give_up: (owner: symbol) => void;
    // Marks a message that the user acts on, such as with a reply, as
    // read, unless its feed marks nothing as read.
    read: (message_id: number) => void;
};

const selections_by_state = new WeakMap<AppState, FeedSelection>();

// The feed's selection for a session's state, shared by the feed,
// which keeps it, and the features that act on the selected message.
export function feed_selection(state: AppState): FeedSelection {
    let selection = selections_by_state.get(state);
    if (selection === undefined) {
        let current: number | undefined;
        let current_owner: symbol | undefined;
        let current_read: ((message_id: number) => void) | undefined;
        const [selected_id, set_signal] = createSignal<number | undefined>(undefined, {
            // A feed gives it up when it goes.
            ownedWrite: true,
        });
        function set_selected_id(id: number | undefined): void {
            current = id;
            set_signal(id);
        }
        selection = {
            selected_id,
            current_id: () => current,
            set_selected_id,
            take(read) {
                const owner = Symbol("feed");
                current_read = read;
                current_owner = owner;
                return owner;
            },
            give_up(owner) {
                if (current_owner === owner) {
                    current_owner = undefined;
                    current_read = undefined;
                    set_selected_id(undefined);
                }
            },
            read(message_id) {
                current_read?.(message_id);
            },
        };
        selections_by_state.set(state, selection);
    }
    return selection;
}

// How far to scroll so that a compose box that opened does not cover
// the row, as Zulip's compose_actions.maybe_scroll_up_selected_message.
// A row nearly as tall as the area stays where it is, as its end is
// not where the user reads.
export function uncovering_scroll_delta(row: RowBox, area: VisibleArea): number {
    const cover = row.top + row.height - area.bottom;
    return cover <= 0 || row.height > area.bottom - area.top - 100 ? 0 : cover + 20;
}
