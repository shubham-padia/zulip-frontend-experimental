// A value that a typeahead works out from the whole store, such as
// how recently each person wrote, when it first needs it, and keeps
// until the typeahead closes.
//
// A memo over the store would track every loaded message, and run
// again for each new message or reaction while the user types.
// The web app keeps such data up to date as events arrive; here it
// is worked out again each time a typeahead opens instead.

import {untrack} from "solid-js";

export type LazySnapshot<T> = {
    // The value, worked out on the first call since the last clear.
    get: () => T;
    // Forgets the value, so that the next get works it out again.
    clear: () => void;
};

export function create_lazy_snapshot<T>(compute: () => T): LazySnapshot<T> {
    let snapshot: {value: T} | undefined;
    return {
        get(): T {
            snapshot ??= {value: untrack(compute)};
            return snapshot.value;
        },
        clear(): void {
            snapshot = undefined;
        },
    };
}
