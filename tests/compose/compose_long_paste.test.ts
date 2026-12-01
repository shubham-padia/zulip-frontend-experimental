import {describe, expect, it} from "vitest";

import {long_paste_options, pasted_text_file} from "../../src/compose/compose_long_paste.ts";

describe("long_paste_options", () => {
    it("offers nothing for a short paste", () => {
        expect(long_paste_options("a".repeat(1999))).toBeUndefined();
    });

    it("offers a file after pasting long text", () => {
        expect(long_paste_options("a".repeat(2000))).toEqual({show_paste_button: false});
        expect(long_paste_options("a".repeat(4999))).toEqual({show_paste_button: false});
    });

    it("asks before pasting very long text", () => {
        expect(long_paste_options("a".repeat(5000))).toEqual({show_paste_button: true});
    });
});

describe("pasted_text_file", () => {
    it("makes a text file of the text", async () => {
        const file = pasted_text_file("Hello");
        expect(file.name).toBe("PastedText.txt");
        expect(file.type).toBe("text/plain");
        expect(await file.text()).toBe("Hello");
    });
});
