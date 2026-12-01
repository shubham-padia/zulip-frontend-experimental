import {describe, expect, it} from "vitest";

import type {NarrowTermContext} from "../../src/narrow_terms.ts";
import {convert_suggestion_to_term, parse_search_string} from "../../src/narrow_terms.ts";
import {contents_from_suggestions} from "../../src/search/search_box.tsx";
import {describe_suggestion, suggestion_parts} from "../../src/search/search_pill.tsx";

const context: NarrowTermContext = {
    channel_name: (channel_id) => (channel_id === 9 ? "Denmark" : undefined),
    channel_id_by_name: (name) => (name === "Denmark" ? 9 : undefined),
    user_full_name: (user_id) => (user_id === 8 || user_id === 11 ? `User ${user_id}` : undefined),
    user_id_by_email_or_name: () => undefined,
    current_user_id: 11,
};

function contents(text: string): ReturnType<typeof contents_from_suggestions> {
    return contents_from_suggestions(parse_search_string(text), (suggestion) =>
        convert_suggestion_to_term(suggestion, context),
    );
}

describe("contents_from_suggestions", () => {
    it("makes pills of valid terms and keeps free text as text", () => {
        expect(contents("channel:Denmark lunch is:starred")).toEqual({
            pills: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "is", operand: "starred", negated: false},
            ],
            text: "lunch",
            has_invalid: false,
        });
    });

    it("keeps invalid terms and an operator to fill in as text", () => {
        expect(contents("is:bogus channel:Denmark sender:")).toEqual({
            pills: [{operator: "channel", operand: 9, negated: false}],
            text: "is:bogus sender:",
            has_invalid: true,
        });
    });

    it("drops duplicate pills", () => {
        expect(contents("is:starred is:starred").pills).toHaveLength(1);
    });
});

describe("describe_suggestion", () => {
    it("says what a one-term suggestion searches for", () => {
        expect(describe_suggestion("lunch plans", context)).toBe("Search for lunch plans");
        expect(describe_suggestion("is:starred", context)).toBe("Starred messages");
        expect(describe_suggestion("-has:link", context)).toBe("Exclude: Messages with links");
        expect(describe_suggestion("sender:11", context)).toBe("Messages you sent");
        expect(describe_suggestion("-sender:11", context)).toBe("Exclude messages you sent");
        expect(describe_suggestion("sender:", context)).toBe("Sent by");
        expect(describe_suggestion("-channel:", context)).toBe(
            "Exclude: Messages in a specific channel",
        );
        expect(describe_suggestion("channels:public", context)).toBe("All public channels");
        expect(describe_suggestion("channel:9", context)).toBeUndefined();
        expect(describe_suggestion("is:bogus", context)).toBeUndefined();
        expect(describe_suggestion("channel:9 topic:lunch", context)).toBeUndefined();
    });
});

describe("suggestion_parts", () => {
    it("shows valid terms as pills and the rest as text", () => {
        expect(suggestion_parts("channel:9 lunch sender:", context)).toEqual([
            {kind: "pill", term: {operator: "channel", operand: 9, negated: false}},
            {kind: "text", text: "lunch"},
            {kind: "text", text: "sender:"},
        ]);
    });
});
