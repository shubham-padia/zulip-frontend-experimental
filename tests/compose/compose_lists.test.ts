import {describe, expect, it} from "vitest";

import {indent_list, insert_line} from "../../src/compose/compose_lists.ts";
import {parse_selection, show_selection} from "../fixtures/text_selection.ts";

const enter = (marked: string): string => show_selection(insert_line(parse_selection(marked)));

function indent(marked: string, direction: "deeper" | "up"): string | undefined {
    const result = indent_list(parse_selection(marked), direction);
    return result && show_selection(result);
}

describe("insert_line", () => {
    it("adds a plain new line outside of lists", () => {
        expect(enter("|")).toBe("\n|");
        expect(enter("|\n- a")).toBe("\n|\n- a");
        expect(enter("one| two")).toBe("one\n| two");
        expect(enter("- a\n«two»")).toBe("- a\n\n|");
    });

    it("continues a bulleted list with the same bullet and indent", () => {
        expect(enter("- a|")).toBe("- a\n- |");
        expect(enter("* a|\nb")).toBe("* a\n* |\nb");
        expect(enter("- a\n  + b| c")).toBe("- a\n  + b\n  + | c");
    });

    it("continues a numbered list with the next number", () => {
        expect(enter("1. a|")).toBe("1. a\n2. |");
        expect(enter("  9. a|")).toBe("  9. a\n  10. |");
    });

    it("ends the list after an empty item", () => {
        expect(enter("- a\n- |")).toBe("- a\n|");
        expect(enter("  - |\nb")).toBe("|\nb");
        expect(enter("1. a\n12. |")).toBe("1. a\n|");
    });

    it("replaces a selection, and leaves code blocks alone", () => {
        expect(enter("- a «b»")).toBe("- a \n|");
        expect(enter("```\n- a|\n```")).toBe("```\n- a\n|\n```");
    });
});

describe("indent_list", () => {
    it("moves the item with the cursor", () => {
        expect(indent("- a\n- b|", "deeper")).toBe("- a\n  - b|");
        expect(indent("- a\n  - b|", "up")).toBe("- a\n- b|");
        expect(indent("|1. a", "deeper")).toBe("  |1. a");
        expect(indent("- a\n |- b", "up")).toBe("- a\n|- b");
    });

    it("moves each selected item, and no other lines", () => {
        expect(indent("«- a\ntext\n- b»\n- c", "deeper")).toBe("  «- a\ntext\n  - b»\n- c");
        expect(indent("  - «a\n - b»", "up")).toBe("- «a\n- b»");
    });

    it("keeps an item that is at the first level", () => {
        expect(indent("- a|", "up")).toBe("- a|");
    });

    it("does nothing outside of lists", () => {
        expect(indent("Hello| world", "deeper")).toBeUndefined();
    });
});
