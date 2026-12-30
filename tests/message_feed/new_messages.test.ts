import {createRoot, createSignal, createStore, flush} from "solid-js";
import {expect, it} from "vitest";

import {create_new_messages} from "../../src/message_feed/new_messages.ts";
import type {AppState} from "../../src/state/types.ts";

function as_unread(ids: readonly number[]): Record<number, true> {
    const unread: Record<number, true> = {};
    for (const id of ids) {
        unread[id] = true;
    }
    return unread;
}

function make_feed(unread_ids: number[]): {
    // Where the new messages begin, and how many there are.
    new_messages: () => [number | undefined, number];
    show: (ids: number[]) => void;
    set_unread: (ids: number[]) => void;
    set_watched: (watched: boolean) => void;
    set_newest_loaded: (loaded: boolean) => void;
    dispose: () => void;
} {
    return createRoot((dispose) => {
        const [message_ids, set_message_ids] = createSignal<number[]>([1, 2, 3]);
        const [is_newest_loaded, set_is_newest_loaded] = createSignal(true);
        const [state, set_state] = createStore<Pick<AppState, "unread_message_ids">>({
            unread_message_ids: as_unread(unread_ids),
        });
        let watched = true;
        const new_messages = create_new_messages({
            state,
            message_ids,
            is_loaded: () => true,
            is_newest_loaded,
            unread_ids: () => Object.keys(state.unread_message_ids).map(Number),
            is_watched: () => watched,
        });
        return {
            new_messages: () => [new_messages().first_id, new_messages().count],
            show(ids) {
                set_message_ids(ids);
                flush();
            },
            set_unread(ids) {
                set_state((draft) => {
                    draft.unread_message_ids = as_unread(ids);
                });
                flush();
            },
            set_watched(value) {
                watched = value;
            },
            set_newest_loaded(loaded) {
                set_is_newest_loaded(loaded);
                flush();
            },
            dispose,
        };
    });
}

it("stays at the first unread message while the user reads", () => {
    const feed = make_feed([2, 3]);
    expect(feed.new_messages()).toEqual([2, 2]);
    feed.set_unread([3]);
    expect(feed.new_messages()).toEqual([2, 2]);
    feed.set_unread([]);
    expect(feed.new_messages()).toEqual([2, 2]);
    feed.dispose();
});

it("moves up to older unread messages that load", () => {
    const feed = make_feed([0, 2, 3]);
    expect(feed.new_messages()).toEqual([2, 2]);
    feed.set_unread([0, 3]);
    feed.show([0, 1, 2, 3]);
    expect(feed.new_messages()).toEqual([0, 3]);
    feed.dispose();
});

it("counts unread messages that are yet to load", () => {
    const feed = make_feed([]);
    feed.set_watched(false);
    feed.set_newest_loaded(false);
    feed.set_unread([2, 3, 4, 5, 6]);
    feed.show([1, 2, 3]);
    expect(feed.new_messages()).toEqual([2, 5]);
    feed.show([1, 2, 3, 4, 5, 6, 7]);
    feed.set_newest_loaded(true);
    expect(feed.new_messages()).toEqual([2, 5]);
    feed.dispose();
});

it("leaves out messages that were deleted or moved away", () => {
    const feed = make_feed([2, 3]);
    expect(feed.new_messages()).toEqual([2, 2]);
    feed.show([1, 3]);
    expect(feed.new_messages()).toEqual([3, 1]);
    feed.show([1]);
    expect(feed.new_messages()).toEqual([undefined, 0]);
    feed.dispose();
});

it("leaves out messages that arrive while the user watches", () => {
    const feed = make_feed([]);
    expect(feed.new_messages()).toEqual([undefined, 0]);
    feed.set_unread([4]);
    feed.show([1, 2, 3, 4]);
    expect(feed.new_messages()).toEqual([undefined, 0]);
    feed.set_unread([]);

    feed.set_watched(false);
    feed.set_unread([5]);
    feed.show([1, 2, 3, 4, 5]);
    expect(feed.new_messages()).toEqual([5, 1]);
    // The user's own message, and another one that is new.
    feed.set_unread([5, 7]);
    feed.show([1, 2, 3, 4, 5, 6, 7]);
    expect(feed.new_messages()).toEqual([5, 2]);

    feed.set_unread([]);
    feed.set_watched(true);
    feed.set_unread([8]);
    feed.show([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(feed.new_messages()).toEqual([5, 2]);
    feed.dispose();
});
