// Plain copies of large parts of the store, for code that reads every
// user of an organization. Each read of the store has a cost, to
// follow what changes, which adds up with thousands of users. A plain
// copy is followed as a whole, and reading it costs nothing more.

import {createMemo, createRoot, deep, runWithOwner} from "solid-js";

import type {AppState} from "./types.ts";

function create_kept_copy<K extends "users" | "presences">(
    key: K,
): (state: Pick<AppState, K>) => AppState[K] {
    const copies = new WeakMap<Pick<AppState, K>, () => AppState[K]>();
    return (state) => {
        let copy = copies.get(state);
        if (copy === undefined) {
            // Without an owner, as it outlasts the component that asks
            // first.
            copy = runWithOwner(null, () => createRoot(() => createMemo(() => deep(state[key]))));
            copies.set(state, copy);
        }
        return copy();
    };
}

// The state must be the app's store, as a copy follows only a store's
// changes.
export const plain_users = create_kept_copy("users");
export const plain_presences = create_kept_copy("presences");
