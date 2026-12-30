import {describe, expect, it} from "vitest";

import {count_messages, split_message} from "../../src/compose/split_message.ts";

describe("split_message", () => {
    const parts = (content: string, max: number): [string, string] => {
        const {position, ending, rest} = split_message(content, max);
        const first = content.slice(0, position).trim() + ending;
        expect(first.length).toBeLessThanOrEqual(max);
        return [first, rest];
    };

    it("prefers the end of a paragraph, then of a line, then of a word", () => {
        expect(parts("0123456789012345\n\n7\n8 9 and more", 20)).toEqual([
            "0123456789012345",
            "7\n8 9 and more",
        ]);
        expect(parts("0123456789012345 7\n8 9 and", 20)).toEqual(["0123456789012345 7", "8 9 and"]);
        expect(parts("0123456789012345 7 and", 20)).toEqual(["0123456789012345 7", "and"]);
        // A word that ends at the limit stays whole.
        expect(parts("01234 6789 more", 10)).toEqual(["01234 6789", "more"]);
    });

    it("cuts a long word at the limit", () => {
        expect(parts("ab 3456789012345", 10)).toEqual(["ab 3456789", "012345"]);
        expect(parts("\n\nab3456789012345", 10)).toEqual(["ab34567890", "12345"]);
    });

    it("ends a code block in the first message, and goes on with it in the rest", () => {
        const code = "Log:\n```py\nfirst line\n  second line\n  third line\n```\nEnd";
        expect(parts(code, 42)).toEqual([
            "Log:\n```py\nfirst line\n  second line\n```",
            "```py\n  third line\n```\nEnd",
        ]);
        // Not after its end.
        expect(parts("```\na\n```\nand some more", 18)).toEqual(["```\na\n```\nand some", "more"]);
        // A line can start with code, too.
        expect(parts("```hello``` is code and more", 19)).toEqual([
            "```hello``` is code",
            "and more",
        ]);
    });

    it("ends and goes on with code in a quote", () => {
        const quote = "````quote\n```js\nlet a = 1;\nlet b = 2;\n```\n````\nYes, and more";
        expect(parts(quote, 38)).toEqual([
            "````quote\n```js\nlet a = 1;\n```\n````",
            "````quote\n```js\nlet b = 2;\n```\n````\nYes, and more",
        ]);
        expect(parts(quote, 56)[1]).toBe("Yes, and more");
    });

    it("does not cut the line that begins a block", () => {
        expect(parts("See this\n```spoiler A long header\ntext", 28)).toEqual([
            "See this",
            "```spoiler A long header\ntext",
        ]);
    });

    it("keeps links whole", () => {
        const link = "[big file.txt](/user_uploads/2/ab/big.txt)";
        expect(parts(`See this: ${link} here`, 40)).toEqual(["See this:", `${link} here`]);
        expect(parts(`${link} here`, 20)[0]).toBe("[big file.txt](/user");
    });
});

describe("count_messages", () => {
    it("counts what is sent", () => {
        expect(count_messages("0123456789  ", 10)).toBe(1);
        expect(count_messages("0123456789a", 10)).toBe(2);
        expect(count_messages("👍".repeat(21), 10)).toBe(3);
    });
});
