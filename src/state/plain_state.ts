// Plain copies of large parts of the store, for code that reads every
// user or channel of an organization. Each read of the store has a
// cost, to follow what changes, which adds up with thousands of them.
// A plain copy is followed as a whole, and reading it costs nothing
// more.

import {createMemo, createRoot, deep, merge, runWithOwner} from "solid-js";

import type {AppState} from "./types.ts";

// Works something out from the state once, and again when what it read
// changes, for everyone who asks.
export function create_kept<S extends object, T>(work_out: (state: S) => T): (state: S) => T {
    const kept = new WeakMap<S, () => T>();
    return (state) => {
        let value = kept.get(state);
        if (value === undefined) {
            // Without an owner, as it outlasts the component that asks
            // first.
            value = runWithOwner(null, () => createRoot(() => createMemo(() => work_out(state))));
            kept.set(state, value);
        }
        return value();
    };
}

function create_kept_copy<
    K extends "users" | "user_groups" | "presences" | "channels" | "unsubscribed_channels",
>(key: K): (state: Pick<AppState, K>) => AppState[K] {
    return create_kept((state: Pick<AppState, K>) => deep(state[key]));
}

// The state must be the app's store, as a copy follows only a store's
// changes.
export const plain_users = create_kept_copy("users");
export const plain_user_groups = create_kept_copy("user_groups");
export const plain_presences = create_kept_copy("presences");
export const plain_channels = create_kept_copy("channels");
export const plain_unsubscribed_channels = create_kept_copy("unsubscribed_channels");

const states_with_plain_users = new WeakMap<AppState, AppState>();

// The store itself, but with the plain copy of its users, for
// suggestions, which search them all on every key.
export function with_plain_users(state: AppState): AppState {
    let result = states_with_plain_users.get(state);
    if (result === undefined) {
        result = merge(state, {
            get users(): AppState["users"] {
                return plain_users(state);
            },
        });
        states_with_plain_users.set(state, result);
    }
    return result;
}
