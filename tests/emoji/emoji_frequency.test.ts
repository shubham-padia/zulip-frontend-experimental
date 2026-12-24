import {describe, expect, it} from "vitest";

import {get_frequently_used_emojis} from "../../src/emoji/emoji_frequency.ts";
import type {Reaction} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";

function reaction(
    emoji_code: string,
    user_id: number,
    reaction_type: Reaction["reaction_type"] = "unicode_emoji",
): Reaction {
    return {emoji_name: emoji_code, emoji_code, reaction_type, user_id};
}

describe("get_frequently_used_emojis", () => {
    it("is empty without reactions", () => {
        expect(get_frequently_used_emojis(make_app_state())).toEqual([]);
    });

    it("ranks the user's own reactions, then popular emoji others use", () => {
        const state = make_app_state({
            messages: {
                1: make_direct_message({
                    id: 1,
                    reactions: [reaction("1f3b8", 11), reaction("1f44d", 8)],
                }),
                2: make_channel_message({
                    id: 2,
                    reactions: [
                        reaction("1f3b8", 11),
                        reaction("1f3b8", 8),
                        reaction("7", 11, "realm_emoji"),
                    ],
                }),
                3: make_channel_message({
                    id: 3,
                    reactions: [reaction("1f3b8", 11), reaction("7", 11, "realm_emoji")],
                }),
            },
        });
        expect(get_frequently_used_emojis(state)).toEqual([
            {emoji_type: "unicode_emoji", emoji_code: "1f3b8"},
            {emoji_type: "unicode_emoji", emoji_code: "1f44d"},
            {emoji_type: "realm_emoji", emoji_code: "7"},
        ]);
    });

    it("ignores muted channels, topics and users", () => {
        const mine = [reaction("1f3b8", 11), reaction("1f3b8", 11)];
        const state = make_app_state({
            channels: {
                9: make_channel({stream_id: 9}),
                10: make_channel({stream_id: 10, is_muted: true}),
            },
            user_topics: make_user_topics({9: {muted: "muted"}}),
            muted_users: {8: 1_764_000_000},
            messages: {
                1: make_channel_message({id: 1, stream_id: 10, reactions: mine}),
                2: make_channel_message({id: 2, stream_id: 9, topic: "Muted", reactions: mine}),
                3: make_channel_message({id: 3, stream_id: 9, reactions: [reaction("1f44d", 8)]}),
            },
        });
        expect(get_frequently_used_emojis(state)).toEqual([]);
    });

    it("starts a row only with a strong emoji and stops at five rows", () => {
        const messages: Record<number, ReturnType<typeof make_channel_message>> = {};
        for (let id = 1; id <= 3; id += 1) {
            messages[id] = make_channel_message({
                id,
                reactions: Array.from({length: 40}, (_, index) =>
                    reaction((0x1f300 + index).toString(16), 11),
                ),
            });
        }
        expect(get_frequently_used_emojis(make_app_state({messages}))).toHaveLength(30);

        // An emoji others used once is below a row's start.
        const weak = make_app_state({
            messages: {1: make_channel_message({id: 1, reactions: [reaction("1f3b8", 8)]})},
        });
        expect(get_frequently_used_emojis(weak)).toEqual([]);
    });
});
