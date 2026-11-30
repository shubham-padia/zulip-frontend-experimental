import {expect, it} from "vitest";

import {same_ids} from "../src/util.ts";

it("compares lists of ids in order", () => {
    expect(same_ids([], [])).toBe(true);
    expect(same_ids([1, 2], [1, 2])).toBe(true);
    expect(same_ids([1, 2], [2, 1])).toBe(false);
    expect(same_ids([1], [1, 2])).toBe(false);
});
