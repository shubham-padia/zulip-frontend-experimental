import {describe, expect, it} from "vitest";

import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import {filter_title, is_search_narrow, search_query} from "../../src/search/filter_narrow_text.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";

const state = make_app_state({
    current_user_id: 11,
    users: {
        8: make_user({user_id: 8, full_name: "King Hamlet"}),
        11: make_user({user_id: 11, full_name: "Iago"}),
    },
});

function term(
    operator: "is" | "has" | "in" | "channels" | "search" | "topic",
    operand: string,
    negated = false,
): NarrowCanonicalTerm {
    return {operator, operand, negated};
}

const sender = (operand: number, negated = false): NarrowCanonicalTerm => ({
    operator: "sender",
    operand,
    negated,
});

describe("filter_title", () => {
    it("names the views the web app names", () => {
        expect(filter_title([term("is", "starred")], state)).toBe("Starred messages");
        expect(filter_title([term("is", "mentioned")], state)).toBe("Mentions");
        expect(filter_title([term("is", "dm")], state)).toBe("Direct message feed");
        expect(filter_title([term("is", "dm", true)], state)).toBe("Channel messages");
        expect(filter_title([term("in", "all")], state)).toBe(
            "All messages including muted channels",
        );
        expect(filter_title([term("channels", "public")], state)).toBe(
            "Messages in all public channels",
        );
        expect(filter_title([sender(8)], state)).toBe("Messages sent by King Hamlet");
        expect(filter_title([sender(11)], state)).toBe("Messages sent by you");
        expect(filter_title([sender(99)], state)).toBe("Messages sent by unknown user");
        expect(filter_title([sender(11), term("has", "reaction")], state)).toBe("Reactions");
    });

    it.each([
        [term("channels", "archived"), "Messages in your archived channels"],
        [term("channels", "archived", true), "Messages not in archived channels"],
        [term("channels", "web-public"), "Messages in all web-public channels"],
        [term("is", "resolved"), "Resolved topics"],
        [term("is", "followed"), "Followed topics"],
        [term("is", "alerted"), "Alerted messages"],
        [term("is", "unread"), "Unread messages"],
    ])("titles %j", (only, title) => {
        expect(filter_title([only], state)).toBe(title);
    });

    it("leaves searches to the search bar", () => {
        for (const terms of [
            [term("search", "lunch")],
            [term("is", "starred"), term("has", "link")],
            [sender(8), term("has", "reaction")],
            [term("has", "link")],
        ]) {
            expect(filter_title(terms, state)).toBeUndefined();
            expect(is_search_narrow(terms, state)).toBe(true);
        }
        // These have a title, but stay in the search bar.
        expect(is_search_narrow([term("is", "unread")], state)).toBe(true);
        expect(is_search_narrow([term("is", "alerted")], state)).toBe(true);
        expect(is_search_narrow([term("is", "starred")], state)).toBe(false);
    });
});

describe("search_query", () => {
    it("joins the free text terms", () => {
        expect(
            search_query([term("search", "lunch"), term("is", "starred"), term("search", "plans")]),
        ).toBe("lunch plans");
        expect(search_query([term("search", "lunch", true)])).toBeUndefined();
    });
});
