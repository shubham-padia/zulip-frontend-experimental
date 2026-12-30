import {afterEach, describe, expect, it} from "vitest";

import {
    default_propagate_mode,
    destination_topic,
    forget_propagate_modes,
    loaded_topic_message_ids,
    merges_topics,
    move_blocker,
    moved_message_count,
    placement_in_view,
    remember_propagate_mode,
} from "../../src/message_actions/message_move.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState, ChannelMessage} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_message} from "../fixtures/example_message.ts";

afterEach(forget_propagate_modes);

const from = {stream_id: 9, topic: "lunch"};
const topic_narrow: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
const channel_narrow: Narrow = {kind: "channel", channel_id: 9};

// Messages 1 to 3 in Denmark > lunch, 4 in another topic and 5 a
// local echo.
function make_state(): AppState {
    return make_app_state({
        messages: {
            1: make_channel_message({id: 1}),
            2: make_channel_message({id: 2, topic: "LUNCH"}),
            3: make_channel_message({id: 3}),
            4: make_channel_message({id: 4, topic: "other"}),
            5: make_channel_message({id: 5, is_local_echo: true}),
        },
    });
}

function message(state: AppState, id: number): ChannelMessage {
    const found = state.messages[id];
    if (found?.type !== "stream") {
        throw new Error("no such message");
    }
    return found;
}

function load(
    state: AppState,
    key: string,
    message_ids: number[],
    found: {found_oldest: boolean; found_newest: boolean},
): void {
    state.narrows[key] = {message_ids, loading: false, failed: false, ...found};
}

describe("placement_in_view", () => {
    it("reads a view of the topic, where it reaches the topic's ends", () => {
        const state = make_state();
        load(state, "topic:9:lunch", [1, 2, 3], {found_oldest: true, found_newest: true});
        expect(placement_in_view(topic_narrow, state, message(state, 1))).toBe("first");
        expect(placement_in_view(topic_narrow, state, message(state, 2))).toBe("intermediate");
        expect(placement_in_view(topic_narrow, state, message(state, 3))).toBe("last");
        load(state, "topic:9:lunch", [1, 2, 3], {found_oldest: false, found_newest: false});
        expect(placement_in_view(topic_narrow, state, message(state, 1))).toBe("intermediate");
        expect(placement_in_view(topic_narrow, state, message(state, 3))).toBe("intermediate");
    });

    it("finds the topic's other messages in a view of its channel", () => {
        const state = make_state();
        load(state, "channel:9", [1, 2, 3, 4], {found_oldest: true, found_newest: true});
        expect(placement_in_view(channel_narrow, state, message(state, 1))).toBe("first");
        expect(placement_in_view(channel_narrow, state, message(state, 2))).toBe("intermediate");
        expect(placement_in_view(channel_narrow, state, message(state, 3))).toBe("last");
        load(state, "channel:9", [1, 4], {found_oldest: true, found_newest: false});
        expect(placement_in_view(channel_narrow, state, message(state, 1))).toBe("first");
        load(state, "channel:9", [2, 3, 4], {found_oldest: false, found_newest: false});
        expect(placement_in_view(channel_narrow, state, message(state, 3))).toBeUndefined();
    });

    it("leaves other views to the server, except a search", () => {
        const state = make_state();
        expect(placement_in_view(channel_narrow, state, message(state, 1))).toBeUndefined();
        expect(placement_in_view({kind: "starred"}, state, message(state, 1))).toBeUndefined();
        const search: Narrow = {
            kind: "filter",
            terms: [{operator: "search", operand: "soup", negated: false}],
        };
        expect(placement_in_view(search, state, message(state, 1))).toBe("last");
        const sender: Narrow = {
            kind: "filter",
            terms: [{operator: "sender", operand: 8, negated: false}],
        };
        expect(placement_in_view(sender, state, message(state, 1))).toBeUndefined();
    });
});

describe("default_propagate_mode", () => {
    it("moves the topic from its first message, and splits it after that", () => {
        expect(default_propagate_mode(from, "first")).toBe("change_all");
        expect(default_propagate_mode(from, "intermediate")).toBe("change_later");
        expect(default_propagate_mode(from, "last")).toBe("change_one");
    });

    it("remembers that the user moved only one message of the topic", () => {
        remember_propagate_mode(from, "change_later");
        expect(default_propagate_mode(from, "first")).toBe("change_all");
        remember_propagate_mode(from, "change_one");
        expect(default_propagate_mode(from, "first")).toBe("change_one");
        expect(default_propagate_mode({stream_id: 9, topic: "other"}, "first")).toBe("change_all");
    });
});

describe("moved_message_count", () => {
    it("counts the topic's messages the client has", () => {
        const state = make_state();
        expect(loaded_topic_message_ids(state, from)).toEqual([1, 2, 3]);
        expect(moved_message_count(undefined, state, from, "change_one", 2)).toEqual({
            count: 1,
            exact: true,
        });
        expect(moved_message_count(undefined, state, from, "change_later", 2)).toEqual({
            count: 2,
            exact: false,
        });
        expect(moved_message_count(undefined, state, from, "change_all", 2)).toEqual({
            count: 3,
            exact: false,
        });
    });

    it("is exact in a view of the topic or its channel that reaches the end", () => {
        const state = make_state();
        load(state, "topic:9:lunch", [1, 2, 3], {found_oldest: false, found_newest: true});
        expect(moved_message_count(topic_narrow, state, from, "change_later", 2).exact).toBe(true);
        expect(moved_message_count(topic_narrow, state, from, "change_all", 2).exact).toBe(false);
        load(state, "channel:9", [1, 2, 3], {found_oldest: true, found_newest: true});
        expect(moved_message_count(channel_narrow, state, from, "change_all", 2).exact).toBe(true);
        // Not in a view that is not loaded, nor of another topic.
        const other: Narrow = {kind: "channel", channel_id: 10};
        expect(moved_message_count(other, state, from, "change_all", 2).exact).toBe(false);
        expect(
            moved_message_count({...topic_narrow, topic: "other"}, state, from, "change_all", 2)
                .exact,
        ).toBe(false);
        Reflect.deleteProperty(state.narrows, "topic:9:lunch");
        expect(moved_message_count(topic_narrow, state, from, "change_all", 2).exact).toBe(false);
    });
});

describe("destination_topic", () => {
    it("is the typed topic, the old one, or general chat where only it is allowed", () => {
        const state = make_state();
        const options = {channel_id: 10, typed_topic: " dinner ", old_topic: "lunch"};
        expect(destination_topic(state, options)).toBe("dinner");
        expect(destination_topic(state, {...options, typed_topic: undefined})).toBe("lunch");
        state.channels[10]!.topics_policy = "empty_topic_only";
        expect(destination_topic(state, options)).toBe("");
    });
});

describe("merges_topics", () => {
    const options = {
        mode: "change_all" as const,
        old_topic: "lunch",
        new_topic: "Dinner",
        channel_topics: ["dinner", "lunch"],
    };

    it("warns about a move into an existing topic", () => {
        expect(merges_topics(options)).toBe(true);
        expect(merges_topics({...options, new_topic: "brunch"})).toBe(false);
    });

    it("does not warn about one message, or a change of case", () => {
        expect(merges_topics({...options, mode: "change_one"})).toBe(false);
        expect(merges_topics({...options, new_topic: "Lunch"})).toBe(false);
    });
});

describe("move_blocker", () => {
    const options = {from, channel_id: 9, typed_topic: "dinner", channel_topics: undefined};

    it("needs a change of channel or topic, including of case", () => {
        const state = make_state();
        expect(move_blocker(state, options)).toBeUndefined();
        expect(move_blocker(state, {...options, typed_topic: " lunch "})).toBe("unchanged");
        expect(move_blocker(state, {...options, typed_topic: "Lunch"})).toBeUndefined();
        expect(move_blocker(state, {...options, typed_topic: undefined})).toBe("unchanged");
        expect(move_blocker(state, {...options, channel_id: 10, typed_topic: undefined})).toBe(
            undefined,
        );
    });

    it("needs a topic where the channel has no general chat", () => {
        const state = make_state();
        expect(move_blocker(state, {...options, typed_topic: ""})).toBeUndefined();
        state.channels[9]!.topics_policy = "disable_empty_topic";
        expect(move_blocker(state, {...options, typed_topic: " "})).toBe("empty_topic");
        expect(move_blocker(state, {...options, typed_topic: "(no topic)"})).toBe("empty_topic");
        expect(move_blocker(state, {...options, typed_topic: "general chat"})).toBe("empty_topic");
    });

    it("needs an existing topic where the user may not start one", () => {
        const state = make_state();
        state.unsubscribed_channels[20] = make_channel_info({
            stream_id: 20,
            can_create_topic_group: {direct_members: [], direct_subgroups: []},
        });
        const to_rome = {...options, channel_id: 20};
        // Until the channel's topics are known, the server decides.
        expect(move_blocker(state, to_rome)).toBeUndefined();
        expect(move_blocker(state, {...to_rome, channel_topics: ["Dinner"]})).toBeUndefined();
        expect(move_blocker(state, {...to_rome, channel_topics: ["soup"]})).toBe(
            "new_topic_not_allowed",
        );
        expect(
            move_blocker(state, {...to_rome, typed_topic: undefined, channel_topics: ["lunch"]}),
        ).toBeUndefined();
        // General chat too, which the user may use once it is there.
        const to_general_chat = {...to_rome, typed_topic: ""};
        expect(move_blocker(state, {...to_general_chat, channel_topics: [""]})).toBeUndefined();
        expect(move_blocker(state, {...to_general_chat, channel_topics: []})).toBe(
            "new_topic_not_allowed",
        );
    });
});
