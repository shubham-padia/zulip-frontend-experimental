// @vitest-environment jsdom

import {expect, it} from "vitest";

import {items_from_text, text_after_paste} from "../../src/pills/pill_text.ts";
import type {NamedItem} from "../../src/pills/pill_text.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

const items: NamedItem[] = [
    {
        type: "user",
        user: make_user({
            user_id: 1,
            full_name: "Othello, the Moor of Venice",
            email: "user1@zulip.test",
            delivery_email: "othello@example.com",
        }),
    },
    {type: "user", user: make_user({user_id: 2, full_name: "Iago"})},
    {
        type: "user_group",
        group: make_user_group({id: 1, name: "role:members", is_system_group: true}),
    },
    {type: "channel", channel: make_app_state().channels[9]!},
];

function parse(text: string): {found: (string | number)[]; rest: string} {
    const result = items_from_text(text, () => items);
    return {
        found: result.items.map((item) => (item.type === "user" ? item.user.user_id : item.type)),
        rest: result.rest,
    };
}

it("finds people by their ids", () => {
    const get_user_name = (user_id: number): string | undefined =>
        user_id === 2 ? "Iago" : undefined;
    const suggest = (query: string): NamedItem[] => (query === "Iago" ? items : []);
    const result = items_from_text("2, 3, 2x", suggest, get_user_name);
    expect(result.items).toEqual([items[1]]);
    expect(result.rest).toBe("3, 2x");
});

it("finds what text names, and keeps the rest", () => {
    expect(parse("iago")).toEqual({found: [2], rest: ""});
    expect(parse(" Iago ,\nothello@EXAMPLE.com\n@members, #denmark, Nobody,, x y")).toEqual({
        found: [2, 1, "user_group", "channel"],
        rest: "Nobody, x y",
    });
    // A name may have a comma.
    expect(parse("Othello, the Moor of Venice")).toEqual({found: [1], rest: ""});
    expect(parse("Iago\nOthello, the Moor of Venice\nNobody")).toEqual({
        found: [2, 1],
        rest: "Nobody",
    });
    expect(parse("Iago, Iago")).toEqual({found: [2], rest: ""});
    // Part of a name isn't enough.
    expect(parse("Iag")).toEqual({found: [], rest: "Iag"});
    expect(parse(" ")).toEqual({found: [], rest: ""});
    // Nor an id that nobody has.
    expect(parse("99")).toEqual({found: [], rest: "99"});
});

it("keeps the line breaks of what is pasted into the input", () => {
    function paste(target: HTMLElement, text: string): string | undefined {
        let result: string | undefined;
        target.addEventListener("paste", (event) => {
            result = text_after_paste(event);
        });
        const event = new Event("paste");
        Object.defineProperty(event, "clipboardData", {value: {getData: () => text}});
        target.dispatchEvent(event);
        return result;
    }
    const input = document.createElement("input");
    input.value = "to: here";
    input.setSelectionRange(4, 8);
    expect(paste(input, "Iago\nCordelia")).toBe("to: Iago\nCordelia");
    expect(paste(document.createElement("textarea"), "Iago")).toBeUndefined();
});
