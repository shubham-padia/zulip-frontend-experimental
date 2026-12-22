// An overlay with a URL of its own, such as #invite, which opens over
// the view before it.

import type {Accessor} from "solid-js";
import {createMemo, untrack} from "solid-js";

import {create_location_hash, view_hash_behind_overlay} from "./narrow_route.ts";

export type OverlayHash = {
    // The current hash if it is the overlay's, or undefined.
    hash: Accessor<string | undefined>;
    // Goes back to the view behind the overlay, if the URL is the
    // overlay's.
    leave: () => void;
};

export function create_overlay_hash(is_overlay_hash: (hash: string) => boolean): OverlayHash {
    const location_hash = create_location_hash();
    const view_hash = createMemo<string>((previous = view_hash_behind_overlay()) =>
        is_overlay_hash(location_hash()) ? previous : location_hash(),
    );
    const hash = (): string | undefined =>
        is_overlay_hash(location_hash()) ? location_hash() : undefined;
    return {
        hash,
        leave() {
            // Untracked: effects call it to act on the URL as it is
            // now, not to run again when the URL changes.
            untrack(() => {
                if (hash() !== undefined) {
                    window.location.hash = view_hash();
                }
            });
        },
    };
}
