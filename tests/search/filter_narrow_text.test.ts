import {describe, expect, it} from "vitest";

import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import {
    empty_filter_banner,
    filter_title,
    is_search_narrow,
    search_query,
} from "../../src/search/filter_narrow_text.ts";
import {make_app_state, make_user} from "../fixtures/app_state.ts";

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
        expect(is_search_narrow([term("is", "unread")], state)).toBe(false);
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

describe("empty_filter_banner", () => {
    it("explains impossible searches", () => {
        expect(empty_filter_banner([term("topic", "a"), term("topic", "b")], state)).toEqual({
            title: "No search results.",
            description:
                "You are searching for messages that belong to more than one topic, which is not possible.",
        });
        expect(empty_filter_banner([sender(8), sender(11)], state).description).toBe(
            "You are searching for messages that are sent by more than one person, which is not possible.",
        );
        expect(empty_filter_banner([sender(11), term("has", "reaction")], state)).toEqual({
            title: "None of your messages have emoji reactions yet.",
        });
        expect(empty_filter_banner([term("search", "x"), term("is", "starred")], state)).toEqual({
            title: "No search results.",
        });
    });

    it.each([
        ["mentioned", "This view will show messages where you are mentioned."],
        ["dm", "You have no direct messages yet!"],
        ["resolved", "No topics in your history are marked as resolved."],
        ["followed", "You aren't following any topics."],
        ["muted", "You have no messages in muted topics and channels."],
        ["alerted", "No search results."],
    ])("says what an empty is:%s view would show", (operand, title) => {
        expect(empty_filter_banner([term("is", operand)], state).title).toBe(title);
    });

    it("says what an empty view would show", () => {
        expect(empty_filter_banner([term("channels", "public")], state).title).toBe(
            "There are no messages here.",
        );
        expect(
            empty_filter_banner([{operator: "dm-including", operand: [99], negated: false}], state)
                .title,
        ).toBe("This user does not exist!");
        expect(empty_filter_banner([term("is", "starred")], state).title).toBe(
            "You have no starred messages.",
        );
        expect(empty_filter_banner([term("is", "unread")], state).title).toBe(
            "You have no unread messages!",
        );
        expect(empty_filter_banner([sender(8)], state).title).toBe(
            "You haven't received any messages sent by King Hamlet yet.",
        );
        expect(empty_filter_banner([sender(99)], state).title).toBe(
            "This user doesn't exist, or you are not allowed to view any of their messages.",
        );
        expect(
            empty_filter_banner([{operator: "dm-including", operand: [8], negated: false}], state)
                .title,
        ).toBe("You have no direct messages including King Hamlet yet.");
        expect(
            empty_filter_banner([{operator: "dm-including", operand: [11], negated: false}], state)
                .title,
        ).toBe("You don't have any direct message conversations yet.");
        expect(
            empty_filter_banner(
                [{operator: "dm-including", operand: [8, 99], negated: false}],
                state,
            ).title,
        ).toBe("One or more of these users do not exist!");
        expect(empty_filter_banner([term("search", "x")], state).title).toBe("No search results.");
        expect(empty_filter_banner([term("is", "starred", true)], state).title).toBe(
            "No search results.",
        );
    });
});
