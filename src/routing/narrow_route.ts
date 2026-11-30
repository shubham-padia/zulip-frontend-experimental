// The current view, from the location's hash. The hash formats are
// the Zulip web app's, so links between the two keep working.

import {type Accessor, createMemo, createSignal, onSettled} from "solid-js";

import {type Narrow, type NarrowUrlContext, parse_narrow_hash} from "../narrow_url.ts";
import type {AppState} from "../state/types.ts";

export type NarrowRoute =
    | {kind: "narrow"; narrow: Narrow}
    // A hash this client has no view for yet, such as #inbox or
    // #settings.
    | {kind: "unsupported"; hash: string};

// Reads the store, so a memo that calls these is updated when
// channels or users change.
export function make_narrow_url_context(state: AppState): NarrowUrlContext {
    return {
        channel_name: (channel_id) => state.channels[channel_id]?.name,
        // Channel names are unique regardless of case, and the web app
        // looks them up that way.
        channel_id_by_name(name) {
            const folded = name.toLowerCase();
            return Object.values(state.channels).find(
                (channel) => channel.name.toLowerCase() === folded,
            )?.stream_id;
        },
        user_full_name: (user_id) => state.users[user_id]?.full_name,
        current_user_id: state.current_user_id,
    };
}

export function parse_route(hash: string, context: NarrowUrlContext): NarrowRoute {
    const narrow = parse_narrow_hash(hash, context);
    return narrow === undefined ? {kind: "unsupported", hash} : {kind: "narrow", narrow};
}

// location.hash, updated on each hashchange. Must be called in a
// reactive owner, which removes the listener when disposed.
export function create_location_hash(): Accessor<string> {
    const [hash, set_hash] = createSignal(window.location.hash);
    onSettled(() => {
        const update = (): void => {
            set_hash(window.location.hash);
        };
        // The hash may have changed before the listener was added.
        update();
        window.addEventListener("hashchange", update);
        return () => {
            window.removeEventListener("hashchange", update);
        };
    });
    return hash;
}

// The route for the current hash. It keeps its identity while the
// narrow stays the same, such as when unrelated state changes, so
// views are not rebuilt.
export function create_narrow_route(state: AppState): Accessor<NarrowRoute> {
    const hash = create_location_hash();
    return createMemo(() => parse_route(hash(), make_narrow_url_context(state)), {
        equals: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    });
}
