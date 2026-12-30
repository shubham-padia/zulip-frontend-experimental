import {describe, expect, it} from "vitest";

import {count_rows, find_in_help} from "../../src/help/find_in_help.ts";

const sections = [
    {title: "Search", rows: ["Initiate a search Ctrl K /", "Filter users W"]},
    {title: "Scrolling", rows: ["Last message End Shift G"]},
    {title: "Café", rows: ["搜索 Ctrl K", "is:starred"]},
];

function find(query: string): string[] {
    return find_in_help(sections, (row) => row, query).flatMap((section) => section.rows);
}

describe("find_in_help", () => {
    it("finds rows whose words start with every typed word", () => {
        expect(find("ctrl k init")).toEqual(["Initiate a search Ctrl K /"]);
        expect(find("MESS last")).toEqual(["Last message End Shift G"]);
        expect(find("starred")).toEqual(["is:starred"]);
        expect(find("essage")).toEqual([]);
        expect(find("ctrl+k init")).toEqual(["Initiate a search Ctrl K /"]);
        expect(find("ctrl + k init")).toEqual(["Initiate a search Ctrl K /"]);
        expect(find("ctrl+")).toHaveLength(2);
        expect(find("ctrl+c")).toEqual([]);
        expect(find("+")).toEqual([]);
        expect(find("/")).toEqual(["Initiate a search Ctrl K /"]);
    });

    it("finds a whole section by its title", () => {
        expect(find("search")).toEqual(sections[0]!.rows);
        expect(find("cafe")).toEqual(sections[2]!.rows);
    });

    it("finds text in the middle of a word without spaces", () => {
        expect(find("索")).toEqual(["搜索 Ctrl K"]);
    });

    it("keeps every row while nothing is typed", () => {
        expect(find_in_help(sections, (row) => row, "  ")).toEqual(sections);
        expect(count_rows(sections)).toBe(5);
    });
});
