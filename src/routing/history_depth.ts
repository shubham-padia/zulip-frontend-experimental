// How far back in the browser's history the view before the current
// one is, so that a back button can go back where the user came from,
// rather than out of the app or into an overlay they closed. Each
// entry keeps its depth among this app's entries, and the depth of
// the view before it, in its history state; an entry without a depth
// is new.

import type {Accessor} from "solid-js";
import {createSignal, onSettled} from "solid-js";

import {type EntryPosition, entry_position, mark_entry, replace_hash} from "./history_entry.ts";
import {is_overlay_hash, view_hash_behind_overlay} from "./narrow_route.ts";

// Drafts, scheduled messages and reminders are overlays in Zulip, so
// closing them returns to the view they were opened over.
const card_view_hashes = new Set(["#drafts", "#scheduled", "#reminders"]);

// The last entry with another view. Undefined until the app has
// shown one since it loaded.
let view_entry: {hash: string; depth: number} | undefined;

function note_entry(depth: number): void {
    const {hash} = window.location;
    if (!card_view_hashes.has(hash) && !is_overlay_hash(hash)) {
        view_entry = {hash, depth};
    }
}

// The last entry without an overlay. Undefined until the app has shown
// one since it loaded.
let shown_entry: (EntryPosition & {hash: string}) | undefined;

// The address that return_to is going back from.
let left_href: string | undefined;

// Goes back to an earlier entry, or shows the hash without one. A new
// entry instead would lead the browser's Back into what was closed, and
// on Android, where Back closes a dialog, would never lead past it.
// With replaces_entry, the earlier entry shows the hash from then on.
function return_to(
    earlier_depth: number | undefined,
    hash: string,
    {replaces_entry = false} = {},
): void {
    const depth = entry_position(window.history.state)?.depth;
    if (earlier_depth === undefined || depth === undefined || earlier_depth >= depth) {
        replace_hash(hash === "" ? "#" : hash);
        return;
    }
    // Going back takes a moment, in which a second Esc must not go back
    // further.
    const {href} = window.location;
    if (left_href === href) {
        return;
    }
    left_href = href;
    // This comes before the hashchange event, so nobody sees the hash
    // that the entry had.
    const on_popstate = (): void => {
        replace_hash(hash === "" ? "#" : hash);
    };
    const stop_waiting = (): void => {
        left_href = undefined;
        clearTimeout(timeout);
        window.removeEventListener("popstate", on_popstate);
        window.removeEventListener("hashchange", stop_waiting);
    };
    const timeout = setTimeout(stop_waiting, 1000);
    window.addEventListener("hashchange", stop_waiting);
    // What closes an overlay may also open another view, which is then
    // where to be.
    setTimeout(() => {
        if (window.location.href === href) {
            if (replaces_entry) {
                window.addEventListener("popstate", on_popstate, {once: true});
            }
            window.history.go(earlier_depth - depth);
        }
    }, 0);
}

// Closes a view that is an overlay in Zulip. Going back in the
// history, rather than to a new entry, returns to the same place in
// the message feed.
export function leave_card_view(): void {
    return_to(view_entry?.depth, view_entry?.hash ?? "#");
}

// The depth of the first of the entries, up to the current one, that the
// open overlay has shown its pages in.
function first_overlay_depth({depth_of_view_before}: EntryPosition): number {
    return depth_of_view_before === undefined ? 0 : depth_of_view_before + 1;
}

// Closes the open overlay that has a URL, whichever of its pages it
// shows, and stays in the view behind it.
export function leave_overlay(): void {
    const position = entry_position(window.history.state);
    const hash = view_hash_behind_overlay();
    const view_before = position?.depth_of_view_before;
    // The view behind isn't the one before in the history when the user
    // came to the overlay with the browser's Back, or opened the app at
    // it. After a reload, only the history tells which view it was.
    if (
        view_before !== undefined &&
        (shown_entry === undefined || shown_entry.depth === view_before)
    ) {
        return_to(view_before, hash);
    } else {
        return_to(position && first_overlay_depth(position), hash, {replaces_entry: true});
    }
}

// Follows Android's Back in such an overlay, which goes to the page of
// it that was shown before, or else closes it.
export function go_back_in_overlay(): void {
    const position = entry_position(window.history.state);
    if (position !== undefined && position.depth > first_overlay_depth(position)) {
        return_to(position.depth - 1, "#");
    } else {
        leave_overlay();
    }
}

// As leave_overlay, whose promise resolves once the overlay has closed,
// when the focus can move. Undefined without an overlay.
export function close_overlay(): Promise<void> | undefined {
    if (!is_overlay_hash(window.location.hash)) {
        return undefined;
    }
    return new Promise<void>((resolve) => {
        window.addEventListener(
            "hashchange",
            () => {
                setTimeout(resolve, 0);
            },
            {once: true},
        );
        leave_overlay();
    });
}

// How many entries before the current one the view before it is, or
// 0 without one. Must be called in a reactive owner, which stops
// following the history when disposed.
export function create_steps_to_view_before(): Accessor<number> {
    const known = entry_position(window.history.state);
    let position = known ?? {depth: 0, depth_of_view_before: undefined};
    if (known === undefined) {
        mark_entry(position);
    }
    let {hash: position_hash} = window.location;

    function note_position(): void {
        const {hash} = window.location;
        position_hash = hash;
        if (!is_overlay_hash(hash)) {
            shown_entry = {...position, hash};
        }
        note_entry(position.depth);
    }

    // A link or a new hash adds an entry after the current one.
    function new_position(): EntryPosition {
        const depth = position.depth + 1;
        if (!is_overlay_hash(position_hash)) {
            return {depth, depth_of_view_before: position.depth};
        }
        // Closing an overlay adds one for the view behind it, which has
        // the same view before it as when the overlay opened. After a
        // jump in the history, the view behind can come later, in an
        // entry that the new one takes the place of.
        const closed_overlay =
            shown_entry?.hash === window.location.hash && shown_entry.depth < position.depth;
        return {
            depth,
            depth_of_view_before: (closed_overlay ? shown_entry : position)?.depth_of_view_before,
        };
    }

    function steps(): number {
        const {depth, depth_of_view_before = depth} = position;
        return depth - depth_of_view_before;
    }

    const [steps_back, set_steps_back] = createSignal(steps());
    view_entry = undefined;
    shown_entry = undefined;
    note_position();
    onSettled(() => {
        const on_hashchange = (): void => {
            // Going back or forward returns to an entry with a
            // position.
            const returned_to = entry_position(window.history.state);
            position = returned_to ?? new_position();
            if (returned_to === undefined) {
                mark_entry(position);
            }
            set_steps_back(steps());
            note_position();
        };
        window.addEventListener("hashchange", on_hashchange);
        return () => {
            window.removeEventListener("hashchange", on_hashchange);
        };
    });
    return steps_back;
}
