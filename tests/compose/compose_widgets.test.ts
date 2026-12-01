import {describe, expect, it} from "vitest";

import {poll_message_content, todo_message_content} from "../../src/compose/compose_widgets.ts";

describe("poll_message_content", () => {
    it("puts the question after /poll and an option on each line", () => {
        expect(poll_message_content("  Lunch? ", ["Pizza ", "", "  ", "Tacos"])).toBe(
            "/poll Lunch?\nPizza\nTacos",
        );
        expect(poll_message_content("Lunch?", [])).toBe("/poll Lunch?\n");
    });
});

describe("todo_message_content", () => {
    it("lists named tasks with their descriptions", () => {
        expect(
            todo_message_content(" Launch ", [
                {name: "Write docs", description: " for users "},
                {name: "Ship", description: ""},
                {name: " ", description: ""},
            ]),
        ).toBe("/todo Launch\nWrite docs: for users\nShip");
    });

    it("gives a list without a title the default one", () => {
        expect(todo_message_content("  ", [{name: "A", description: ""}])).toBe(
            "/todo Task list\nA",
        );
    });
});
