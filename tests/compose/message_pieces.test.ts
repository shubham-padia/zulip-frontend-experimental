import {describe, expect, it} from "vitest";

import {file_token} from "../../src/compose/file_tokens.ts";
import {field_position, message_pieces, overflow_start} from "../../src/compose/message_pieces.ts";

const plan = file_token("plan.pdf");
// Ten characters in the message.
const markdown = (): string => "0123456789";

describe("overflow_start", () => {
    it("counts files as the message has them", () => {
        const text = `ab${plan}cdef`;
        const after = 2 + plan.length;
        expect(overflow_start(text, 16, markdown)).toBeUndefined();
        expect(overflow_start(text, 14, markdown)).toBe(after + 2);
        expect(overflow_start(text, 12, markdown)).toBe(after);
        // A file does not fit in part.
        expect(overflow_start(text, 11, markdown)).toBe(2);
        expect(overflow_start(text, 1, markdown)).toBe(1);
    });

    it("leaves out what is not sent, and counts an emoji once", () => {
        expect(overflow_start("\n\n👍👍ab  \n", 4, markdown)).toBeUndefined();
        expect(overflow_start("\n\n👍👍ab  \n", 3, markdown)).toBe(7);
    });
});

describe("field_position", () => {
    it("finds a place of the message in the field", () => {
        const text = `ab${plan}cdef`;
        const after = 2 + plan.length;
        expect([0, 2, 12, 14].map((position) => field_position(text, position, markdown))).toEqual([
            0,
            2,
            after,
            after + 2,
        ]);
        expect(field_position(`${plan}${plan}`, 20, markdown)).toBe(2 * plan.length);
        // The line of a file that is left out is not in the message.
        expect(field_position(`ab\n${plan}\ncd`, 4, () => "")).toBe(plan.length + 5);
    });
});

describe("message_pieces", () => {
    it("divides the text at files and at the limit", () => {
        const text = `abcd${plan}ef`;
        const shown = (over_from?: number): [string, boolean][] =>
            message_pieces(text, over_from).map(({text: piece, token, is_over}) => [
                token?.label ?? piece,
                is_over,
            ]);
        expect(shown()).toEqual([
            ["abcd", false],
            ["plan.pdf", false],
            ["ef", false],
        ]);
        expect(shown(2)).toEqual([
            ["ab", false],
            ["cd", true],
            ["plan.pdf", true],
            ["ef", true],
        ]);
        expect(shown(4 + plan.length)).toEqual([
            ["abcd", false],
            ["plan.pdf", false],
            ["ef", true],
        ]);
    });
});
