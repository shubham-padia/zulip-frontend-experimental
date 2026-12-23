// Where the feed on screen is, for features outside it that ask
// whether its newest messages are in view, or go to them.

import {createSignal} from "solid-js";

import type {AppState} from "../state/types.ts";

type FeedPlace = {
    // Whether there are messages below the screen. Reactive.
    is_above_end: () => boolean;
    scroll_to_end: () => void;
    // Whether the button at the end of the feed offers the next
    // conversation. Not reactive.
    offers_next_conversation: () => boolean;
};

export type FeedEnd = FeedPlace & {
    // A feed registers when it mounts, and calls the returned function
    // when it goes. One that goes after the next one mounted, as when
    // the narrow changes, leaves the next one's place alone.
    register: (place: FeedPlace) => () => void;
};

const ends_by_state = new WeakMap<AppState, FeedEnd>();

function create_feed_end(): FeedEnd {
    let current: FeedPlace | undefined;
    const [place, set_place] = createSignal<FeedPlace | undefined>(undefined);
    return {
        is_above_end: () => place()?.is_above_end() === true,
        scroll_to_end() {
            current?.scroll_to_end();
        },
        offers_next_conversation: () => current?.offers_next_conversation() === true,
        register(new_place) {
            current = new_place;
            set_place(new_place);
            return () => {
                if (current === new_place) {
                    current = undefined;
                    set_place(undefined);
                }
            };
        },
    };
}

export function feed_end(state: AppState): FeedEnd {
    let end = ends_by_state.get(state);
    if (end === undefined) {
        end = create_feed_end();
        ends_by_state.set(state, end);
    }
    return end;
}
