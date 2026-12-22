// How many of the browser's history entries before the current one
// are this app's, so that a back button can go back where the user
// came from, rather than out of the app. Each entry keeps its depth
// in its history state; an entry without one is new.

import type {Accessor} from "solid-js";
import {createSignal, onSettled} from "solid-js";
import * as z from "zod/mini";

import {is_overlay_hash} from "./narrow_route.ts";

const entry_schema = z.object({zulip_history_depth: z.number()});

function entry_depth(state: unknown): number | undefined {
    const parsed = entry_schema.safeParse(state);
    return parsed.success ? parsed.data.zulip_history_depth : undefined;
}

// Keeps whatever else the entry's state holds.
function mark_entry(depth: number): void {
    const state: unknown = window.history.state;
    window.history.replaceState(
        {...(state instanceof Object && state), zulip_history_depth: depth},
        "",
    );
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
    const depth = entry_depth(window.history.state);
    if (view_entry !== undefined && depth !== undefined && view_entry.depth < depth) {
        window.history.go(view_entry.depth - depth);
    } else {
        window.location.hash = view_entry?.hash ?? "#";
    }
}

// The depth of the current entry: 0 for the first entry of this
// app. Must be called in a reactive owner, which stops following
// the history when disposed.
export function create_history_depth(): Accessor<number> {
    const initial = entry_depth(window.history.state);
    const [depth, set_depth] = createSignal(initial ?? 0);
    if (initial === undefined) {
        mark_entry(0);
    }
    view_entry = undefined;
    note_entry(initial ?? 0);
    onSettled(() => {
        // Going back or forward returns to an entry with a depth; a
        // link or a new hash adds one after the current entry.
        const on_hashchange = (): void => {
            const known = entry_depth(window.history.state);
            const current = known ?? depth() + 1;
            if (known === undefined) {
                mark_entry(current);
            }
            set_depth(current);
            note_entry(current);
        };
        window.addEventListener("hashchange", on_hashchange);
        return () => {
            window.removeEventListener("hashchange", on_hashchange);
        };
    });
    return depth;
}
