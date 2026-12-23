import {createRoot, flush} from "solid-js";
import {describe, expect, it} from "vitest";

import {
    compare_numbers,
    compare_text,
    create_table_sort,
} from "../../../src/settings/sections/table_sort.ts";

const rows = [
    {name: "beta", size: 2},
    {name: "Alpha", size: 3},
    {name: "gamma", size: 1},
];
const compare = {
    name: (a: (typeof rows)[number], b: (typeof rows)[number]) => compare_text(a.name, b.name),
    size: (a: (typeof rows)[number], b: (typeof rows)[number]) => compare_numbers(a.size, b.size),
};

describe("create_table_sort", () => {
    it("sorts by a column, and reverses on a second click", () => {
        const {sort, dispose} = createRoot((dispose) => ({
            sort: create_table_sort<"name" | "size">("name"),
            dispose,
        }));
        expect(sort.sort(rows, compare).map((row) => row.name)).toEqual(["Alpha", "beta", "gamma"]);
        expect(sort.column("name").sorted).toBe("ascending");
        expect(sort.column("size").sorted).toBeUndefined();

        sort.column("name").on_sort();
        flush();
        expect(sort.direction()).toBe("descending");
        expect(sort.sort(rows, compare).map((row) => row.name)).toEqual(["gamma", "beta", "Alpha"]);

        sort.column("size").on_sort();
        flush();
        expect(sort.key()).toBe("size");
        expect(sort.direction()).toBe("ascending");
        expect(sort.sort(rows, compare).map((row) => row.size)).toEqual([1, 2, 3]);
        dispose();
    });

    it("keeps equal rows sorted by the columns before, and each column's direction", () => {
        const {sort, dispose} = createRoot((dispose) => ({
            sort: create_table_sort<"name" | "size">("name"),
            dispose,
        }));
        const same_size = [
            {name: "a", size: 2},
            {name: "c", size: 1},
            {name: "b", size: 2},
        ];
        const names = (): string[] => sort.sort(same_size, compare).map((row) => row.name);
        sort.column("name").on_sort();
        flush();
        sort.column("size").on_sort();
        flush();
        expect(names()).toEqual(["c", "b", "a"]);
        sort.column("size").on_sort();
        flush();
        expect(names()).toEqual(["b", "a", "c"]);

        sort.column("name").on_sort();
        flush();
        expect(sort.column("name").sorted).toBe("descending");
        expect(names()).toEqual(["c", "b", "a"]);
        dispose();
    });

    it("keeps the order of rows that no column tells apart", () => {
        createRoot((dispose) => {
            const sort = create_table_sort<"size">("size");
            const same = [
                {name: "b", size: 1},
                {name: "a", size: 1},
            ];
            expect(sort.sort(same, {size: compare.size}).map((row) => row.name)).toEqual([
                "b",
                "a",
            ]);
            dispose();
        });
    });

    it("starts descending if asked", () => {
        createRoot((dispose) => {
            const sort = create_table_sort<"size">("size", "descending");
            expect(sort.sort(rows, compare).map((row) => row.size)).toEqual([3, 2, 1]);
            dispose();
        });
    });

    it("compares text numerically and without case", () => {
        expect(compare_text("file 2", "file 10")).toBeLessThan(0);
        expect(compare_text("a", "A")).toBe(0);
    });
});
