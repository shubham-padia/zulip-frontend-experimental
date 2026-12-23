// How far back in the browser's history the view before the current
// one is, so that a back button can go back where the user came from,
// rather than out of the app or into an overlay they closed. Each
// entry keeps its depth among this app's entries, and the depth of
// the view before it, in its history state; an entry without a depth
// is new.

import type {Accessor} from "solid-js";
import {createSignal, onSettled} from "solid-js";
import * as z from "zod/mini";

import {update_history_entry} from "./history_entry.ts";
import {is_overlay_hash} from "./narrow_route.ts";

const entry_schema = z.object({
    zulip_history_depth: z.number(),
    zulip_depth_of_view_before: z.optional(z.number()),
});

type EntryPosition = {
    depth: number;
    // Undefined when no view of this app came before.
    depth_of_view_before: number | undefined;
};

function entry_position(state: unknown): EntryPosition | undefined {
    const parsed = entry_schema.safeParse(state);
    return parsed.success
        ? {
              depth: parsed.data.zulip_history_depth,
              depth_of_view_before: parsed.data.zulip_depth_of_view_before,
          }
        : undefined;
}

function mark_entry({depth, depth_of_view_before}: EntryPosition): void {
    update_history_entry({
        zulip_history_depth: depth,
        ...(depth_of_view_before !== undefined && {
            zulip_depth_of_view_before: depth_of_view_before,
        }),
    });
}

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

// Closes a view that is an overlay in Zulip. Going back in the
// history, rather than to a new entry, returns to the same place in
// the message feed.
export function leave_card_view(): void {
    const depth = entry_position(window.history.state)?.depth;
    if (view_entry !== undefined && depth !== undefined && view_entry.depth < depth) {
        window.history.go(view_entry.depth - depth);
    } else {
        window.location.hash = view_entry?.hash ?? "#";
    }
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
    // The last entry without an overlay.
    let shown: (EntryPosition & {hash: string}) | undefined;

    function note_position(): void {
        const {hash} = window.location;
        if (!is_overlay_hash(hash)) {
            shown = {...position, hash};
        }
        note_entry(position.depth);
    }

    // A link or a new hash adds an entry after the current one.
    // Closing an overlay adds one for the view behind it, which has
    // the same view before it as when the overlay opened.
    function new_position(): EntryPosition {
        const closed_overlay = position.depth !== shown?.depth;
        return {
            depth: position.depth + 1,
            depth_of_view_before:
                closed_overlay && shown?.hash === window.location.hash
                    ? shown.depth_of_view_before
                    : shown?.depth,
        };
    }

    function steps(): number {
        const {depth, depth_of_view_before = depth} = position;
        // After a jump in the history, the view shown last can come
        // after the current entry.
        return Math.max(0, depth - depth_of_view_before);
    }

    const [steps_back, set_steps_back] = createSignal(steps());
    view_entry = undefined;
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
