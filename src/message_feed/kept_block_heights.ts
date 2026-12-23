// The heights that the list measured in the feeds shown before. With
// them, a feed that opens again draws the right blocks in the right
// place at once, instead of after some frames of measuring.

import type {VListHandle} from "virtua/solid";

import type {AppState} from "../state/types.ts";

type Heights = VListHandle["cache"];

const MAX_FEEDS = 30;

type Kept = {first_item: string | number; heights: Heights};
// By narrow, the last used at the end.
const kept_feeds = new WeakMap<AppState, Map<string, Kept>>();

export function keep_block_heights(
    state: AppState,
    narrow_key: string,
    items: readonly (string | number)[],
    heights: Heights,
): void {
    const first_item = items[0];
    if (first_item === undefined) {
        return;
    }
    let kept_by_narrow = kept_feeds.get(state);
    if (kept_by_narrow === undefined) {
        kept_by_narrow = new Map();
        kept_feeds.set(state, kept_by_narrow);
    }
    kept_by_narrow.delete(narrow_key);
    kept_by_narrow.set(narrow_key, {first_item, heights});
    for (const oldest of kept_by_narrow.keys()) {
        if (kept_by_narrow.size <= MAX_FEEDS) {
            break;
        }
        kept_by_narrow.delete(oldest);
    }
}

// Undefined once the feed starts with another block, as the heights
// are by position. The list still measures each block it draws, so
// heights from another width, or of blocks that changed, only are
// better guesses than none.
export function kept_block_heights(
    state: AppState,
    narrow_key: string,
    items: readonly (string | number)[],
): Heights | undefined {
    const kept = kept_feeds.get(state)?.get(narrow_key);
    return kept !== undefined && kept.first_item === items[0] ? kept.heights : undefined;
}
