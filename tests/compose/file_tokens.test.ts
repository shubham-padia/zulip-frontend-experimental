import {describe, expect, it} from "vitest";

import {changed_range} from "../../src/compose/compose_textarea.ts";
import {
    MAX_EDITED_LABEL_WIDTH,
    MAX_LABEL_WIDTH,
    expand_file_tokens,
    file_label,
    file_token,
    find_file_tokens,
    label_width_for_line,
    replace_file_tokens,
    selection_around_tokens,
    text_padding,
    without_broken_tokens,
} from "../../src/compose/file_tokens.ts";

const none_taken = (): boolean => false;
const plan = file_token("plan.pdf");
const walk = file_token("walk (2).mp4", {extra_padding: 9});

describe("file_label", () => {
    it("shortens a long name in its middle, by how wide it is", () => {
        expect(file_label("a name that fits it.pdf", MAX_LABEL_WIDTH, none_taken)).toBe(
            "a name that fits it.pdf",
        );
        expect(
            file_label("the last plan of the whole harbor.pdf", MAX_LABEL_WIDTH, none_taken),
        ).toBe("the last plan…arbor.pdf");
        expect(file_label("a name that fits it.pdf", MAX_EDITED_LABEL_WIDTH, none_taken)).toBe(
            "a name…ts it.pdf",
        );
        expect(file_label("港口計劃的最後一個版本和照片.pdf", MAX_LABEL_WIDTH, none_taken)).toBe(
            "港口計劃的最後…和照片.pdf".replace("和照片", "照片"),
        );
    });

    it("fits on the shortest line, with the start and the end of the name", () => {
        const line_width = 8;
        const label = file_label(
            "photo of the quay.txt",
            label_width_for_line(line_width),
            none_taken,
        );
        expect(label).toBe("p….txt");
        // With an "o" being 0.56em wide and a space 0.28em.
        const [token] = find_file_tokens(file_token(label));
        const spaces = file_token(label).split("\u{A0}").length - 1;
        expect(token!.label.length * 0.56 + spaces * 0.28).toBeLessThanOrEqual(line_width);
    });

    it("tells files with the same name apart", () => {
        const taken = new Set(["image.png", "image.png (2)"]);
        expect(file_label("image.png", MAX_LABEL_WIDTH, (label) => taken.has(label))).toBe(
            "image.png (3)",
        );
    });

    it("has only spaces that a token can have", () => {
        expect(
            file_label("Shot\u{202F}1\u{A0}of\n2\u{2060}.png", MAX_LABEL_WIDTH, none_taken),
        ).toBe("Shot 1 of 2 .png");
        expect(file_label(" ", MAX_LABEL_WIDTH, none_taken)).toBe("?");
    });
});

describe("file_token", () => {
    it("has nothing that a line could break at", () => {
        expect(walk).not.toMatch(/[ \t\n]/);
        // Such as after a hyphen, or between ideographs.
        for (const [name, letter] of [
            ["a-b", "-"],
            ["港口", "港"],
            ["👩‍👧!", "👩‍👧"],
        ] as const) {
            expect(file_token(name)).toContain(`${letter}\u{2060}`);
        }
    });

    it("has room for what its chip says", () => {
        const {length} = file_token("a");
        expect(file_token("a", {extra_padding: 5})).toHaveLength(length + 5);
        expect(file_token("a", {has_narrow_spaces: true}).length).toBeGreaterThan(length);
        // No text where the chip would not fit on a line with it.
        const wide = {extra_padding: 9, line_width: 15};
        expect(file_token("plan.pdf", wide)).toHaveLength(plan.length + 9);
        expect(file_token("MOW-WOMEN.pdf", wide)).toBe(file_token("MOW-WOMEN.pdf"));
        expect(text_padding("offline, waiting")).toBeGreaterThan(text_padding("100%"));
    });
});

describe("find_file_tokens", () => {
    it("finds each with its name", () => {
        const text = `The ${plan}, ${walk}\u{A0}and\u{A0}more`;
        expect(find_file_tokens(text)).toEqual([
            {start: 4, end: 4 + plan.length, label: "plan.pdf", has_text_room: false},
            {
                start: 6 + plan.length,
                end: 6 + plan.length + walk.length,
                label: "walk (2).mp4",
                has_text_room: true,
            },
        ]);
    });
});

describe("replace_file_tokens", () => {
    it("keeps the selection where it was in the text", () => {
        const text = `ab${plan}cd${walk}ef`;
        const selection = {text, start: 1, end: text.length - 1};
        expect(replace_file_tokens(selection, ({label}) => `[${label}]`)).toEqual({
            text: "ab[plan.pdf]cd[walk (2).mp4]ef",
            start: 1,
            end: 29,
        });
        // In a token, it goes to the start.
        expect(replace_file_tokens({text, start: 5, end: 5}, () => "")).toEqual({
            text: "abcdef",
            start: 2,
            end: 2,
        });
        expect(expand_file_tokens(text, () => "x")).toBe("abxcdxef");
        // What is left out leaves no empty line.
        expect(expand_file_tokens(`ab\n${plan}\n${walk}\ncd ${plan}\n`, () => "")).toBe(
            "ab\ncd \n",
        );
    });
});

describe("selection_around_tokens", () => {
    const text = `ab${plan}cd`;
    const [start, end] = [2, 2 + plan.length];
    const cursor = (position: number, before: number): number => {
        const selection = selection_around_tokens(
            {text, start: position, end: position},
            {start: before, end: before},
            true,
        );
        expect(selection.end).toBe(selection.start);
        return selection.start;
    };

    it("moves the cursor on to the other side", () => {
        expect(cursor(start + 1, start)).toBe(end);
        expect(cursor(end - 1, end)).toBe(start);
        expect(cursor(1, start)).toBe(1);
        expect(cursor(start, 1)).toBe(start);
        expect(cursor(end, 1)).toBe(end);
    });

    it("goes to the nearer side after a click", () => {
        expect(cursor(start + 3, 0)).toBe(start);
        expect(cursor(end - 3, 0)).toBe(end);
    });

    it("selects all of a file", () => {
        const none = {start: 0, end: 0};
        expect(selection_around_tokens({text, start: 1, end: 5}, none, false)).toEqual({
            start: 1,
            end,
        });
        expect(selection_around_tokens({text, start: 5, end: end + 1}, none, false)).toEqual({
            start,
            end: end + 1,
        });
    });
});

describe("without_broken_tokens", () => {
    const labels = new Set(["plan.pdf", "walk (2).mp4"]);
    const repaired = (before: string, after: string): string | undefined =>
        without_broken_tokens(before, after, {
            edit: changed_range(before, after),
            is_file: (label) => labels.has(label),
        })?.text;

    it("takes the rest of a token with its part", () => {
        // As deleting the word before the cursor does.
        const before = `The ${plan} and`;
        expect(repaired(before, `The ${plan.slice(0, 10)} and`)).toBe("The  and");
        // As typing in its name does.
        const typed = plan.replace("plan", "plxan");
        expect(repaired(before, `The ${typed} and`)).toBe("The x and");
    });

    it("leaves whole tokens alone", () => {
        const before = `${plan} ${walk}`;
        expect(repaired(before, `${plan} and ${walk}`)).toBeUndefined();
        // The two begin the same, so that the change seems to be within them.
        expect(repaired(before, walk)).toBeUndefined();
        expect(repaired(before, "")).toBeUndefined();
    });

    it("leaves what was not a token before", () => {
        expect(repaired("a", "a\u{2060}b")).toBeUndefined();
        expect(repaired(plan, `${plan}\u{2060}b`)).toBeUndefined();
    });
});
