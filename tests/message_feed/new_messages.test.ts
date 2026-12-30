import {createMemo, createRoot, createSignal, createStore, flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import {create_new_messages} from "../../src/message_feed/new_messages.ts";
import type {AppState} from "../../src/state/types.ts";
import {array_compare} from "../../src/util.ts";

let dispose_feed: (() => void) | undefined;

afterEach(() => {
    dispose_feed?.();
});

type Loaded = {ids: number[]; oldest?: boolean; newest?: boolean};

// A feed of a conversation, or of several ones.
function make_feed(
    unread_ids: number[],
    first_loaded: Loaded,
    is_conversation = true,
): {
    // Where the new messages begin, and how many there are.
    new_messages: () => [number | undefined, number];
    update: (update: {loaded?: Loaded; unread?: number[]}) => void;
    set_watched: (watched: boolean) => void;
    restore: (message_ids: number[]) => void;
} {
    return createRoot((dispose) => {
        dispose_feed = dispose;
        const [loaded, set_loaded] = createSignal(first_loaded);
        const [state, set_state] = createStore<Pick<AppState, "unread_message_ids">>({
            unread_message_ids: Object.fromEntries(unread_ids.map((id) => [id, true as const])),
        });
        const all_unread_ids = (): number[] => Object.keys(state.unread_message_ids).map(Number);
        let watched = true;
        const {new_messages, restore} = create_new_messages({
            state,
            // Each changes on its own, as in the feed.
            message_ids: createMemo(() => loaded().ids, {equals: array_compare}),
            is_oldest_loaded: createMemo(() => loaded().oldest ?? true),
            is_newest_loaded: createMemo(() => loaded().newest ?? true),
            is_watched: () => watched,
            unread_count: () => (is_conversation ? all_unread_ids().length : undefined),
            first_unread_id: () => (is_conversation ? all_unread_ids()[0] : undefined),
        });
        return {
            new_messages: () => [new_messages().first_id, new_messages().count],
            update({loaded: new_loaded, unread}) {
                if (unread !== undefined) {
                    set_state((draft) => {
                        draft.unread_message_ids = Object.fromEntries(
                            unread.map((id) => [id, true as const]),
                        );
                    });
                }
                if (new_loaded !== undefined) {
                    set_loaded(new_loaded);
                }
                flush();
            },
            set_watched(value) {
                watched = value;
            },
            restore(message_ids) {
                restore(message_ids);
                flush();
            },
        };
    });
}

function range(first: number, last: number): number[] {
    return Array.from({length: last - first + 1}, (_, index) => first + index);
}

it("stays at the first unread message while the user reads", () => {
    const feed = make_feed([2, 3], {ids: [1, 2, 3]});
    expect(feed.new_messages()).toEqual([2, 2]);
    feed.update({unread: [3]});
    expect(feed.new_messages()).toEqual([2, 2]);
    feed.update({unread: []});
    expect(feed.new_messages()).toEqual([2, 2]);
});

it("does not count messages that the user marks as unread", () => {
    const feed = make_feed([3], {ids: [1, 2, 3]});
    feed.update({unread: [2, 3]});
    expect(feed.new_messages()).toEqual([3, 1]);
    feed.update({unread: [2]});
    expect(feed.new_messages()).toEqual([3, 1]);
});

it("leaves out messages that were deleted or moved away", () => {
    const feed = make_feed([2, 3], {ids: [1, 2, 3]});
    feed.update({loaded: {ids: [1, 3]}, unread: [3]});
    expect(feed.new_messages()).toEqual([3, 1]);
    feed.update({loaded: {ids: [1]}, unread: []});
    expect(feed.new_messages()).toEqual([undefined, 0]);
});

it("starts again with what comes after the user read everything and left", () => {
    const feed = make_feed([2, 3], {ids: [1, 2, 3]});
    feed.set_watched(false);
    // While something is unread, what comes is added.
    feed.update({unread: [3, 4], loaded: {ids: [1, 2, 3, 4]}});
    expect(feed.new_messages()).toEqual([2, 3]);
    feed.update({unread: []});
    // The user's own message, and another one that is new.
    feed.update({unread: [6], loaded: {ids: [1, 2, 3, 4, 5, 6]}});
    expect(feed.new_messages()).toEqual([6, 1]);
});

it("starts again where an older unread message is moved in", () => {
    const feed = make_feed([7, 8], {ids: [1, 7, 8]});
    feed.set_watched(false);
    feed.update({unread: []});
    feed.update({unread: [4], loaded: {ids: [1, 4, 7, 8]}});
    expect(feed.new_messages()).toEqual([4, 1]);
});

it("leaves out what arrives while the user watches, also once they look away", () => {
    const feed = make_feed([], {ids: [1, 2, 3]});
    feed.update({unread: [4, 5], loaded: {ids: [1, 2, 3, 4, 5]}});
    expect(feed.new_messages()).toEqual([undefined, 0]);
    feed.set_watched(false);
    feed.update({unread: [5]});
    expect(feed.new_messages()).toEqual([undefined, 0]);
    feed.update({unread: [5, 6], loaded: {ids: [1, 2, 3, 4, 5, 6]}});
    expect(feed.new_messages()).toEqual([6, 1]);
});

it("counts what loads at the end of a part of the feed that was read", () => {
    const feed = make_feed(range(60, 100), {ids: range(1, 50), newest: false});
    expect(feed.new_messages()).toEqual([undefined, 0]);
    feed.update({loaded: {ids: range(1, 100)}});
    expect(feed.new_messages()).toEqual([60, 41]);
});

it("counts a conversation's messages that are not loaded, live", () => {
    const feed = make_feed(range(50, 500), {ids: range(1, 100), newest: false});
    expect(feed.new_messages()).toEqual([50, 451]);
    // Some are read, more arrive, and some are deleted.
    feed.update({unread: range(60, 500)});
    expect(feed.new_messages()).toEqual([50, 451]);
    feed.update({unread: range(60, 503)});
    expect(feed.new_messages()).toEqual([50, 454]);
    feed.update({unread: range(60, 499)});
    expect(feed.new_messages()).toEqual([50, 450]);
    feed.update({loaded: {ids: range(1, 499)}});
    expect(feed.new_messages()).toEqual([50, 450]);
});

it("shows where the new messages begin only once that is loaded", () => {
    const feed = make_feed(range(50, 500), {ids: range(1, 100), newest: false});
    feed.update({unread: range(101, 500)});
    // Such as with the End key.
    feed.update({loaded: {ids: range(401, 500), oldest: false}, unread: []});
    expect(feed.new_messages()).toEqual([undefined, 0]);
    feed.update({loaded: {ids: range(45, 500), oldest: false}});
    expect(feed.new_messages()[0]).toBe(50);
});

it("shows no beginning below unread messages that are yet to load", () => {
    const feed = make_feed(range(50, 90), {ids: range(60, 90), oldest: false});
    expect(feed.new_messages()).toEqual([undefined, 0]);
    feed.update({loaded: {ids: range(1, 90)}});
    expect(feed.new_messages()).toEqual([50, 41]);
});

it("counts only what is loaded in a feed of several conversations", () => {
    const feed = make_feed(range(50, 500), {ids: range(1, 100), newest: false}, false);
    expect(feed.new_messages()).toEqual([50, 51]);
});

it("shows no beginning at the first loaded message of several conversations", () => {
    const feed = make_feed(range(50, 90), {ids: range(60, 90), oldest: false}, false);
    expect(feed.new_messages()).toEqual([undefined, 0]);
    feed.update({loaded: {ids: range(40, 90), oldest: false}});
    expect(feed.new_messages()).toEqual([50, 41]);
});

it("notices that the end has loaded, also without another message", () => {
    const feed = make_feed([], {ids: [1, 2, 3], oldest: false, newest: false}, false);
    feed.update({loaded: {ids: [1, 2, 3], oldest: false}});
    feed.update({unread: [4], loaded: {ids: [1, 2, 3, 4], oldest: false}});
    expect(feed.new_messages()).toEqual([undefined, 0]);
});

it("does not wait for unread messages that were moved away or muted", () => {
    const feed = make_feed([2, 3], {ids: [1, 2, 3]}, false);
    feed.set_watched(false);
    feed.update({loaded: {ids: [1, 3]}});
    expect(feed.new_messages()).toEqual([3, 1]);
    feed.update({unread: [2]});
    feed.update({unread: [2, 4], loaded: {ids: [1, 3, 4]}});
    expect(feed.new_messages()).toEqual([4, 1]);
    // Such as when the topic is unmuted.
    feed.update({loaded: {ids: [1, 2, 3, 4]}});
    expect(feed.new_messages()).toEqual([2, 2]);
});

it("takes back that the user read the messages before one that arrived", () => {
    // The user marked 1 as unread, which was not new.
    const feed = make_feed([2, 3], {ids: [1, 2, 3]});
    feed.set_watched(false);
    feed.update({unread: [1, 2, 3]});
    feed.update({unread: []});
    feed.update({unread: [4], loaded: {ids: [1, 2, 3, 4]}});
    expect(feed.new_messages()).toEqual([4, 1]);
    feed.restore([1, 2, 3]);
    expect(feed.new_messages()).toEqual([2, 3]);
});
