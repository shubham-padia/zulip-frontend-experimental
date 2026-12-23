import {describe, expect, it} from "vitest";

import type {StatusEmoji} from "../../src/state/types.ts";
import {
    get_status_emoji,
    has_user_status,
    status_emoji_dict,
} from "../../src/user_status/status_emoji.ts";
import {make_app_state} from "../fixtures/app_state.ts";

const car: StatusEmoji = {
    emoji_name: "car",
    emoji_code: "1f697",
    reaction_type: "unicode_emoji",
};
const spin: StatusEmoji = {
    emoji_name: "old_name",
    emoji_code: "1",
    reaction_type: "realm_emoji",
};
const state = make_app_state({
    realm_emoji: {
        "1": {
            id: "1",
            name: "spin",
            source_url: "/user_avatars/2/emoji/images/1.gif",
            still_url: "/user_avatars/2/emoji/images/still/1.png",
            deactivated: false,
            author_id: 8,
        },
    },
    user_status_emoji: {8: car},
    user_status_texts: {12: "Lunch"},
});

describe("status_emoji_dict", () => {
    it("reads each kind of emoji", () => {
        expect(status_emoji_dict(state, car)).toEqual({
            is_realm_emoji: false,
            name: "car",
            aliases: ["car"],
            emoji_code: "1f697",
        });
        // Its name may have changed since.
        expect(status_emoji_dict(state, spin)).toMatchObject({
            is_realm_emoji: true,
            name: "spin",
            url: "/user_avatars/2/emoji/images/1.gif",
            still_url: "/user_avatars/2/emoji/images/still/1.png",
        });
        expect(
            status_emoji_dict(state, {
                emoji_name: "zulip",
                emoji_code: "zulip",
                reaction_type: "zulip_extra_emoji",
            }),
        ).toMatchObject({name: "zulip"});
    });

    it("shows nothing for a custom emoji that is gone", () => {
        expect(status_emoji_dict(state, {...spin, emoji_code: "2"})).toBeUndefined();
    });
});

it("knows who has a status", () => {
    expect(get_status_emoji(state, 8)?.name).toBe("car");
    expect(get_status_emoji(state, 12)).toBeUndefined();
    expect([8, 12, 11].map((user_id) => has_user_status(state, user_id))).toEqual([
        true,
        true,
        false,
    ]);
});
