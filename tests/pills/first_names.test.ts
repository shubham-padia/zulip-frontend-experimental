import {expect, it} from "vitest";

import {first_names} from "../../src/pills/first_names.ts";

it("shortens names to their first word", () => {
    expect(first_names(["King Hamlet", "Othello, the Moor of Venice", "Zoe"])).toEqual([
        "King",
        "Othello",
        "Zoe",
    ]);
    expect(first_names(["Jean-Luc Moreau", "O'Neil (they)", "山田 太郎"])).toEqual([
        "Jean-Luc",
        "O'Neil",
        "山田",
    ]);
    expect(first_names([])).toEqual([]);
});

it("keeps the names of people who share a first name", () => {
    expect(first_names(["Maya Rao", "maya Alves", "Tom Berg"])).toEqual([
        "Maya Rao",
        "maya Alves",
        "Tom",
    ]);
});

it("keeps names that begin with an initial or a title", () => {
    expect(first_names(["J. Kim", "Dr. Lee", "K Rao", "😎"])).toEqual([
        "J. Kim",
        "Dr. Lee",
        "K Rao",
        "😎",
    ]);
});
