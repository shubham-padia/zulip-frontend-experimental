import {createRoot, createSignal, createStore, flush} from "solid-js";
import {expect, it} from "vitest";

import {create_first_new_message} from "../../src/message_feed/first_new_message.ts";
import type {AppState} from "../../src/state/types.ts";

function as_unread(ids: readonly number[]): Record<number, true> {
    const unread: Record<number, true> = {};
    for (const id of ids) {
        unread[id] = true;
    }
    return unread;
}

function make_feed(unread_ids: number[]): {
    first_new_id: () => number | undefined;
    show: (ids: number[]) => void;
    set_unread: (ids: number[]) => void;
    set_watched: (watched: boolean) => void;
    dispose: () => void;
} {
    return createRoot((dispose) => {
        const [message_ids, set_message_ids] = createSignal<number[]>([1, 2, 3]);
        const [state, set_state] = createStore<Pick<AppState, "unread_message_ids">>({
            unread_message_ids: as_unread(unread_ids),
        });
        let watched = true;
        return {
            first_new_id: create_first_new_message({
                state,
                message_ids,
                is_loaded: () => true,
                is_watched: () => watched,
            }),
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
            dispose,
        };
    });
}

it("stays at the first unread message while the user reads", () => {
    const feed = make_feed([2, 3]);
    expect(feed.first_new_id()).toBe(2);
    feed.set_unread([3]);
    expect(feed.first_new_id()).toBe(2);
    feed.set_unread([]);
    expect(feed.first_new_id()).toBe(2);
    feed.dispose();
});

it("moves up to older unread messages that load", () => {
    const feed = make_feed([0, 2]);
    expect(feed.first_new_id()).toBe(2);
    feed.show([0, 1, 2, 3]);
    expect(feed.first_new_id()).toBe(0);
    feed.dispose();
});

it("leaves out messages that arrive while the user watches", () => {
    const feed = make_feed([]);
    expect(feed.first_new_id()).toBeUndefined();
    feed.set_unread([4]);
    feed.show([1, 2, 3, 4]);
    expect(feed.first_new_id()).toBeUndefined();
    feed.set_unread([]);

    feed.set_watched(false);
    feed.set_unread([5]);
    feed.show([1, 2, 3, 4, 5]);
    expect(feed.first_new_id()).toBe(5);
    feed.set_unread([5, 6]);
    feed.show([1, 2, 3, 4, 5, 6]);
    expect(feed.first_new_id()).toBe(5);
    feed.dispose();
});
