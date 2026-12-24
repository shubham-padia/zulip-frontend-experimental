import {createRoot, createStore, flush} from "solid-js";
import {describe, expect, it} from "vitest";

import type {AppState, DesktopIconCountDisplay} from "../../src/state/types.ts";
import {
    add_unread,
    remove_all_unreads,
    remove_unread,
    set_unread_channel,
    unread_place,
} from "../../src/state/unread.ts";
import type {CountDisplay} from "../../src/state/unread_counts.ts";
import {
    calculate_notifiable_count,
    channel_count_display,
    combined_feed_unread_count,
    get_counts,
    get_mention_counts,
    get_topics_with_unread_mentions,
    is_same_count_display,
    num_unread_for_topic,
    section_count_display,
    shared_unread_counts,
    tab_title_unread_prefix,
    topic_has_any_unread_mentions,
} from "../../src/state/unread_counts.ts";
import {get_topic_visibility_policy, set_user_topic} from "../../src/state/user_topics.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";

function unread(...message_ids: number[]): Record<number, true> {
    return Object.fromEntries(message_ids.map((message_id) => [message_id, true]));
}

it("counts unread messages by channel and topic", () => {
    const state = make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona"}),
        },
        unread_message_ids: unread(1, 2, 3, 4, 5, 6),
        unread_channel_messages: {
            1: {stream_id: 9, topic: "lunch"},
            2: {stream_id: 9, topic: "Lunch"},
            3: {stream_id: 9, topic: "dinner"},
            4: {stream_id: 10, topic: "plays"},
        },
    });
    const counts = get_counts(state);
    expect(counts.channels.get(9)).toMatchObject({unmuted_count: 3, muted_count: 0});
    expect(counts.channels.get(10)).toMatchObject({unmuted_count: 1, muted_count: 0});
    expect(counts.channels.get(11)).toBeUndefined();
    expect(num_unread_for_topic(counts, 9, "LUNCH")).toBe(2);
    expect(num_unread_for_topic(counts, 9, "dinner")).toBe(1);
    expect(num_unread_for_topic(counts, 9, "breakfast")).toBe(0);
    expect(num_unread_for_topic(counts, 11, "lunch")).toBe(0);
    // Unread messages that are not channel messages.
    expect(counts.direct_messages).toBe(2);
});

it("knows where unread messages are, loaded or not", () => {
    const state = make_app_state({
        current_user_id: 11,
        unread_message_ids: unread(1, 2, 3),
        unread_channel_messages: {1: {stream_id: 9, topic: "lunch"}},
        unread_direct_messages: {2: "8,12"},
    });
    expect(unread_place(state, 1)).toEqual({type: "stream", stream_id: 9, topic: "lunch"});
    expect(unread_place(state, 2)).toEqual({type: "private", recipient_ids: [8, 12, 11]});
    // A direct message of a conversation the client does not know.
    expect(unread_place(state, 3)).toBeUndefined();
});

it("follows the counts as messages are read, unread and moved", () => {
    const state = make_app_state();
    add_unread(state, 1, {stream_id: 9, topic: "lunch"});
    add_unread(state, 2, {stream_id: 9, topic: "Lunch"});
    add_unread(state, 3, undefined);
    expect(state.unread_topic_counts).toEqual({9: {lunch: 2}});
    expect(state.unread_direct_message_count).toBe(1);
    // Marking an unread message as unread again counts it once.
    add_unread(state, 2, {stream_id: 9, topic: "Lunch"});
    add_unread(state, 3, undefined);
    expect(state.unread_direct_message_count).toBe(1);
    set_unread_channel(state, 2, {stream_id: 10, topic: "plays"});
    expect(state.unread_topic_counts).toEqual({9: {lunch: 1}, 10: {plays: 1}});
    remove_unread(state, 1);
    remove_unread(state, 3);
    // Not unread.
    remove_unread(state, 4);
    expect(state.unread_topic_counts).toEqual({10: {plays: 1}});
    expect(get_counts(state).direct_messages).toBe(0);
    add_unread(state, 5, undefined);
    remove_all_unreads(state);
    expect(state.unread_topic_counts).toEqual({});
    expect(state.unread_direct_message_count).toBe(0);
});

// Every object has a "constructor", which must not pass for the
// topic's count or policy.
it("counts topics named as what every object has", () => {
    const topics = {
        1: {stream_id: 9, topic: "constructor"},
        2: {stream_id: 9, topic: "Constructor"},
        3: {stream_id: 9, topic: "__proto__"},
        4: {stream_id: 10, topic: "constructor"},
        5: {stream_id: 10, topic: "__proto__"},
    };
    const channels = {
        9: make_channel({stream_id: 9, name: "Denmark"}),
        10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
    };
    const loaded = make_app_state({
        channels,
        unread_message_ids: unread(1, 2, 3, 4, 5),
        unread_channel_messages: topics,
    });
    const live = make_app_state({channels});
    for (const [message_id, topic] of Object.entries(topics)) {
        add_unread(live, Number(message_id), topic);
    }
    for (const state of [loaded, live]) {
        // A policy for another topic of the channel.
        set_user_topic(state, 10, "plays", {
            topic_name: "plays",
            last_updated: 1,
            visibility_policy: "followed",
        });
        const counts = get_counts(state);
        expect(num_unread_for_topic(counts, 9, "constructor")).toBe(2);
        expect(num_unread_for_topic(counts, 9, "__proto__")).toBe(1);
        expect(counts.channels.get(9)).toMatchObject({unmuted_count: 3, muted_count: 0});
        expect(counts.channels.get(10)).toMatchObject({unmuted_count: 0, muted_count: 2});
        expect(combined_feed_unread_count(counts)).toBe(3);
        expect(get_topic_visibility_policy(state, 10, "constructor")).toBeUndefined();

        set_user_topic(state, 10, "__proto__", {
            topic_name: "__proto__",
            last_updated: 1,
            visibility_policy: "unmuted",
        });
        expect(get_topic_visibility_policy(state, 10, "__proto__")).toBe("unmuted");
        remove_unread(state, 1);
        remove_unread(state, 2);
        expect(num_unread_for_topic(get_counts(state), 9, "constructor")).toBe(0);
        expect(combined_feed_unread_count(get_counts(state))).toBe(2);
    }
});

it("counts in the Combined feed what the combined feed shows", () => {
    const state = make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
        },
        unread_message_ids: unread(1, 2, 3, 4, 5, 6, 7, 8),
        unread_channel_messages: {
            1: {stream_id: 9, topic: "lunch"},
            2: {stream_id: 10, topic: "plays"},
            3: {stream_id: 99, topic: "elsewhere"},
            4: {stream_id: 9, topic: "Dinner"},
            5: {stream_id: 10, topic: "Acts"},
            6: {stream_id: 10, topic: "scenes"},
            7: {stream_id: 9, topic: "tea"},
        },
        user_topics: make_user_topics({
            9: {dinner: "muted", tea: "followed"},
            10: {acts: "unmuted", scenes: "followed"},
        }),
    });
    const counts = get_counts(state);
    // The direct message 8, lunch and tea in Denmark, and the unmuted
    // and followed topics of the muted Verona; not the muted topic,
    // the muted channel's other topic or the unsubscribed channel.
    expect(combined_feed_unread_count(counts)).toBe(5);
    expect(counts.channels.get(9)).toEqual({
        unmuted_count: 2,
        muted_count: 1,
        followed_count: 1,
        is_muted: false,
    });
    expect(counts.channels.get(10)).toEqual({
        unmuted_count: 2,
        muted_count: 1,
        followed_count: 1,
        is_muted: true,
    });
    // Unsubscribed channels are not counted, but their topics are.
    expect(counts.channels.has(99)).toBe(false);
    expect(counts.channels.get(99)).toBeUndefined();
    expect(num_unread_for_topic(counts, 99, "elsewhere")).toBe(1);
    expect(counts.followed_topics).toBe(2);
});

function display_state(): ReturnType<typeof make_app_state> {
    return make_app_state({
        channels: {
            1: make_channel({stream_id: 1, name: "plain"}),
            2: make_channel({stream_id: 2, name: "muted", is_muted: true}),
            3: make_channel({stream_id: 3, name: "muted with unmuted", is_muted: true}),
            4: make_channel({stream_id: 4, name: "muted topic only"}),
            5: make_channel({stream_id: 5, name: "muted topic mention"}),
            6: make_channel({stream_id: 6, name: "read"}),
        },
        unread_message_ids: unread(1, 2, 3, 4, 5, 6, 7),
        unread_channel_messages: {
            1: {stream_id: 1, topic: "a"},
            2: {stream_id: 2, topic: "a"},
            3: {stream_id: 2, topic: "b"},
            4: {stream_id: 3, topic: "a"},
            5: {stream_id: 3, topic: "loud"},
            6: {stream_id: 4, topic: "quiet"},
            7: {stream_id: 5, topic: "quiet"},
        },
        unread_mention_ids: unread(7),
        user_topics: make_user_topics({
            3: {loud: "unmuted"},
            4: {quiet: "muted"},
            5: {quiet: "muted"},
        }),
    });
}

describe("channel_count_display", () => {
    it("shows the counts the web app's left sidebar shows", () => {
        const state = display_state();
        const counts = get_counts(state);
        const mentions = get_mention_counts(state);
        const display = (channel_id: number): CountDisplay =>
            channel_count_display(counts, mentions, channel_id, "all_channels");
        const none = {count: 0, is_masked: false, is_muted: false, mention: "none"};
        expect(display(1)).toEqual({...none, count: 1});
        // A muted channel shows its muted unread messages.
        expect(display(2)).toEqual({...none, count: 2, is_muted: true});
        // Unless it has unmuted ones, which it shows instead.
        expect(display(3)).toEqual({...none, count: 1});
        // A channel that is not muted hides the unread messages of
        // its muted topics, unless one mentions the user.
        expect(display(4)).toEqual(none);
        expect(display(5)).toEqual({...none, count: 1, is_muted: true, mention: "muted"});
        expect(display(6)).toEqual(none);
        expect(display(99)).toEqual(none);
    });

    it("masks counts as web_stream_unreads_count_display_policy says", () => {
        const state = display_state();
        const counts = get_counts(state);
        const mentions = get_mention_counts(state);
        const masked = (policy: "unmuted_channels" | "no_channels"): boolean[] =>
            [1, 2, 3, 4].map(
                (channel_id) =>
                    channel_count_display(counts, mentions, channel_id, policy).is_masked,
            );
        // Only muted channels without unmuted unread messages; a
        // count of zero is never masked.
        expect(masked("unmuted_channels")).toEqual([false, true, false, false]);
        expect(masked("no_channels")).toEqual([true, true, true, false]);
    });
});

describe("section_count_display", () => {
    it("counts unmuted unread messages, or muted ones if there are no others", () => {
        const state = display_state();
        const counts = get_counts(state);
        const mentions = get_mention_counts(state);
        const display = (...channel_ids: number[]): CountDisplay =>
            section_count_display(counts, mentions, channel_ids, "unmuted_channels");
        const none = {count: 0, is_masked: false, is_muted: false, mention: "none"};
        expect(display(1, 2, 3)).toEqual({...none, count: 2});
        expect(display(2, 4)).toEqual({...none, count: 3, is_masked: true, is_muted: true});
        expect(display(1, 5)).toEqual({...none, count: 1, mention: "muted"});
        expect(display(6, 99)).toEqual(none);
        mentions.unmuted_channels.add(1);
        expect(display(1, 5)).toEqual({...none, count: 1, mention: "unmuted"});
        expect(is_same_count_display(display(1), display(1))).toBe(true);
        expect(is_same_count_display(display(1), display(1, 2, 3))).toBe(false);
    });
});

describe("mentions", () => {
    it("counts mentions by where they are", () => {
        const state = make_app_state({
            channels: {
                9: make_channel({stream_id: 9, name: "Denmark"}),
                10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
            },
            unread_message_ids: unread(1, 2, 3, 4, 5),
            unread_channel_messages: {
                1: {stream_id: 9, topic: "lunch"},
                2: {stream_id: 9, topic: "tea"},
                3: {stream_id: 10, topic: "plays"},
                4: {stream_id: 99, topic: "elsewhere"},
            },
            unread_mention_ids: unread(1, 2, 3, 4, 5),
            user_topics: make_user_topics({9: {tea: "followed"}}),
        });
        const mentions = get_mention_counts(state);
        expect(mentions.count).toBe(5);
        expect(mentions.direct_message_count).toBe(1);
        expect(mentions.followed_topic_count).toBe(1);
        expect(mentions.channels).toEqual(new Set([9, 10]));
        expect(mentions.unmuted_channels).toEqual(new Set([9]));
    });
});

describe("calculate_notifiable_count", () => {
    // Three direct messages, one of them a mention; a mention in an
    // unfollowed topic; two messages in a followed topic, one of them
    // a mention; and a message in a muted channel.
    const state = make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
        },
        unread_message_ids: unread(1, 2, 3, 4, 5, 6, 7),
        unread_direct_message_count: 3,
        unread_channel_messages: {
            4: {stream_id: 9, topic: "lunch"},
            5: {stream_id: 9, topic: "tea"},
            6: {stream_id: 9, topic: "tea"},
            7: {stream_id: 10, topic: "plays"},
        },
        unread_mention_ids: unread(1, 4, 5),
        user_topics: make_user_topics({9: {tea: "followed"}}),
    });

    it.each<[DesktopIconCountDisplay, number]>([
        ["all_messages", 6],
        ["dm_mention_followed_topic", 6],
        ["dm_mention", 5],
        ["none", 0],
    ])("counts %s", (setting, count) => {
        expect(
            calculate_notifiable_count(get_counts(state), get_mention_counts(state), setting),
        ).toBe(count);
    });

    it("prefixes the tab title with the count", () => {
        expect(tab_title_unread_prefix(state)).toBe("(6) ");
        state.user_settings.desktop_icon_count_display = "none";
        expect(tab_title_unread_prefix(state)).toBe("");
    });
});

describe("shared_unread_counts", () => {
    it("counts once for every reader, and outlives the first", () => {
        const [state, set_state] = createStore<AppState>(make_app_state());
        const dispose_first = createRoot((dispose) => {
            shared_unread_counts(state);
            return dispose;
        });
        dispose_first();
        const shared = shared_unread_counts(state);
        expect(shared_unread_counts(state)).toBe(shared);
        expect(shared.tab_title_prefix()).toBe("");
        set_state((draft) => {
            add_unread(draft, 41, {conversation: "8"});
            add_unread(draft, 42, {stream_id: 9, topic: "lunch"});
        });
        flush();
        expect(shared.counts().direct_messages).toBe(1);
        expect(shared.notifiable_count()).toBe(2);
        expect(shared.tab_title_prefix()).toBe("(2) ");
    });
});

it("finds a channel's topics with unread mentions", () => {
    const state = make_app_state({
        unread_message_ids: unread(1, 2, 3, 4),
        unread_channel_messages: {
            1: {stream_id: 9, topic: "Lunch"},
            2: {stream_id: 9, topic: "dinner"},
            3: {stream_id: 10, topic: "plays"},
        },
        // Message 4 is a direct message.
        unread_mention_ids: unread(1, 3, 4),
    });
    expect(get_topics_with_unread_mentions(state, 9)).toEqual(new Set(["lunch"]));
    expect(get_topics_with_unread_mentions(state, 10)).toEqual(new Set(["plays"]));
    expect(get_topics_with_unread_mentions(state, 11)).toEqual(new Set());
    expect(topic_has_any_unread_mentions(state, 9, "LUNCH")).toBe(true);
    expect(topic_has_any_unread_mentions(state, 9, "dinner")).toBe(false);
});
