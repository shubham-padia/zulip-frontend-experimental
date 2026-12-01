import {describe, expect, it} from "vitest";

import type {StatusEmoji} from "../../src/state/types.ts";
import {
    cleared_status,
    default_status_suggestions,
    status_changed,
    status_update,
} from "../../src/user_status/user_status_data.ts";

const calendar: StatusEmoji = {
    emoji_name: "calendar",
    emoji_code: "1f4c5",
    reaction_type: "unicode_emoji",
};

describe("user_status_data", () => {
    it("offers the suggestions without emoji until the emoji data loads", () => {
        expect(default_status_suggestions(undefined).map(({emoji}) => emoji)).toEqual(
            Array.from({length: 7}, () => undefined),
        );
    });

    it("finds a change in the trimmed text or the emoji", () => {
        const old_status = {status_text: "In a meeting", emoji: calendar};
        expect(status_changed(old_status, {status_text: " In a meeting ", emoji: calendar})).toBe(
            false,
        );
        expect(status_changed(old_status, {status_text: "Busy", emoji: calendar})).toBe(true);
        expect(
            status_changed(old_status, {
                status_text: "In a meeting",
                emoji: {...calendar, emoji_code: "1f4c6"},
            }),
        ).toBe(true);
        expect(
            status_changed(
                {status_text: undefined, emoji: undefined},
                {status_text: "", emoji: undefined},
            ),
        ).toBe(false);
    });

    it("sends the whole status", () => {
        expect(status_update({status_text: " Busy ", emoji: undefined})).toEqual({
            status_text: "Busy",
            emoji_name: "",
            emoji_code: "",
            reaction_type: "unicode_emoji",
        });
        expect(cleared_status).toEqual({
            status_text: "",
            emoji_name: "",
            emoji_code: "",
            reaction_type: "unicode_emoji",
        });
    });
});
