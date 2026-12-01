import {describe, expect, it} from "vitest";

import {message_length_status} from "../../src/compose/compose_limit.ts";

describe("message_length_status", () => {
    it("shows nothing while far from the limit", () => {
        expect(message_length_status("a".repeat(99), 1000)).toEqual({
            level: "ok",
            remaining_characters: 901,
        });
        expect(message_length_status("", 1000)).toMatchObject({level: "ok"});
    });

    it("counts down the last 900 characters", () => {
        expect(message_length_status("a".repeat(100), 1000)).toEqual({
            level: "approaching",
            remaining_characters: 900,
        });
        expect(message_length_status("a".repeat(1000), 1000)).toEqual({
            level: "approaching",
            remaining_characters: 0,
        });
    });

    it("goes negative over the limit", () => {
        expect(message_length_status("a".repeat(1002), 1000)).toEqual({
            level: "over",
            remaining_characters: -2,
        });
    });

    it("counts code points, without trailing whitespace", () => {
        expect(message_length_status(`${"😀".repeat(1000)}  \n`, 1000)).toEqual({
            level: "approaching",
            remaining_characters: 0,
        });
    });
});
