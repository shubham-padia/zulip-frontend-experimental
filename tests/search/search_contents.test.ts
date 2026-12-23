import {describe, expect, it} from "vitest";

import type {
    NarrowCanonicalTerm,
    NarrowTermContext,
    SearchTermSuggestion,
} from "../../src/narrow_terms.ts";
import {convert_suggestion_to_term, parse_search_string} from "../../src/narrow_terms.ts";
import {contents_from_suggestions} from "../../src/search/search_contents.ts";
import {
    describe_suggestion as describe_search_suggestion,
    read_typed_text,
    suggestion_parts,
} from "../../src/search/suggestion_descriptions.ts";

const context: NarrowTermContext = {
    channel_name: (channel_id) => (channel_id === 9 ? "Denmark" : undefined),
    channel_id_by_name: (name) => (name === "Denmark" ? 9 : undefined),
    channel_id_by_old_name: () => undefined,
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

    it("makes a pill of the general chat topic, unless topic: is to fill in", () => {
        const suggestions = parse_search_string("channel:Denmark topic:");
        const to_term = (suggestion: SearchTermSuggestion): NarrowCanonicalTerm | undefined =>
            convert_suggestion_to_term(suggestion, context);
        expect(contents_from_suggestions(suggestions, to_term)).toMatchObject({
            pills: [{operator: "channel"}, {operator: "topic", operand: ""}],
            text: "",
        });
        expect(contents_from_suggestions(suggestions, to_term, true)).toMatchObject({
            pills: [{operator: "channel"}],
            text: "topic:",
        });
    });

    it("drops duplicate pills", () => {
        expect(contents("is:starred is:starred").pills).toHaveLength(1);
    });
});

const text = (value: string): {kind: "text"; text: string} => ({kind: "text", text: value});

// Where what the user typed does not matter.
const describe_suggestion = (
    search_string: string,
    typed = search_string,
): ReturnType<typeof describe_search_suggestion> =>
    describe_search_suggestion(search_string, context, read_typed_text(typed), true);

describe("describe_suggestion", () => {
    it("says what a one-term suggestion searches for", () => {
        expect(describe_suggestion("lunch plans")).toEqual(text("Search for lunch plans"));
        expect(describe_suggestion("is:starred")).toEqual(text("Starred messages"));
        expect(describe_suggestion("-is:starred")).toEqual(text("Exclude starred messages"));
        expect(describe_suggestion("-is:resolved")).toEqual(text("Unresolved topics"));
        expect(describe_suggestion("in:home")).toEqual(text("Messages in home"));
        expect(describe_suggestion("-in:home")).toEqual(text("Exclude messages in home"));
        expect(describe_suggestion("-has:link")).toEqual(text("Exclude messages with links"));
        expect(describe_suggestion("sender:11")).toEqual(text("Messages you sent"));
        expect(describe_suggestion("-sender:11")).toEqual(text("Exclude messages you sent"));
        expect(describe_suggestion("channels:public")).toEqual(text("All public channels"));
        expect(describe_suggestion("near:42")).toEqual(text("Messages around 42"));
        expect(describe_suggestion("id:42")).toEqual(text("Message ID 42"));
        expect(describe_suggestion("date:")).toEqual(text("Messages sent around a specific date"));
        expect(describe_suggestion("date:2026-03-05")).toEqual(
            text("Messages sent around March 5, 2026"),
        );
        expect(describe_suggestion("channel:9")).toEqual({
            kind: "channel",
            channel_id: 9,
            negated: false,
        });
        expect(describe_suggestion("-topic:", "-to")).toEqual(text("Exclude topic"));
        expect(describe_suggestion("-topic:lunch")).toEqual({
            kind: "topic",
            topic: "lunch",
            negated: true,
        });
    });

    it.each([
        ["is:dm", "Direct messages", "Exclude direct messages"],
        ["is:starred", "Starred messages", "Exclude starred messages"],
        ["is:mentioned", "Messages that mention you", "Exclude messages that mention you"],
        ["is:alerted", "Alerted messages", "Exclude alerted messages"],
        ["is:unread", "Unread messages", "Exclude unread messages"],
        ["is:resolved", "Resolved topics", "Unresolved topics"],
        ["is:followed", "Followed topics", "Exclude followed topics"],
        ["is:muted", "Muted messages", "Exclude muted messages"],
        ["has:link", "Messages with links", "Exclude messages with links"],
        ["has:image", "Messages with images", "Exclude messages with images"],
        ["has:attachment", "Messages with attachments", "Exclude messages with attachments"],
        ["has:reaction", "Messages with reactions", "Exclude messages with reactions"],
        ["channels:public", "All public channels", "Exclude all public channels"],
        ["channels:web-public", "All web-public channels", "Exclude all web-public channels"],
        ["channels:archived", "Archived channels", "Exclude archived channels"],
        ["channel:", "Messages in a specific channel", "Exclude messages in a specific channel"],
        ["channels:", "Channel type", "Exclude channel type"],
        ["dm:", "Direct messages with", "Exclude direct messages with"],
        ["dm-including:", "Direct messages including", "Exclude direct messages including"],
        ["sender:", "Sent by", "Exclude sent by"],
        ["mentions:", "Messages mentioning", "Exclude messages mentioning"],
        ["in:", "Messages in", "Exclude messages in"],
        ["near:", "Messages around", "Exclude messages around"],
        ["id:", "Message ID", "Exclude message ID"],
        [
            "date:",
            "Messages sent around a specific date",
            "Exclude messages sent around a specific date",
        ],
        ["with:", "Unknown operator", "Unknown operator"],
    ])("describes %s and its negated form", (search_string, description, negated) => {
        expect(describe_suggestion(search_string)).toEqual(text(description));
        expect(describe_suggestion(`-${search_string}`)).toEqual(text(negated));
    });

    it("tells guests that they see only some public channels", () => {
        const describe_for_guest = (
            search_string: string,
        ): ReturnType<typeof describe_search_suggestion> =>
            describe_search_suggestion(
                search_string,
                context,
                read_typed_text(search_string),
                false,
            );
        expect(describe_for_guest("channels:public")).toEqual(
            text("All public channels that you can view"),
        );
        expect(describe_for_guest("-channels:public")).toEqual(
            text("Exclude all public channels that you can view"),
        );
        expect(describe_for_guest("channels:web-public")).toEqual(text("All web-public channels"));
    });

    it("describes an operator to fill in", () => {
        expect(describe_suggestion("sender:")).toEqual(text("Sent by"));
        expect(describe_suggestion("-channel:")).toEqual(
            text("Exclude messages in a specific channel"),
        );
        expect(describe_suggestion("channels:")).toEqual(text("Channel type"));
        expect(describe_suggestion("topic:", "to")).toEqual(text("Topic"));
        expect(describe_suggestion("topic:")).toEqual({kind: "topic", topic: "", negated: false});
        expect(describe_suggestion("id:")).toEqual(text("Message ID"));
        expect(describe_suggestion("with:")).toEqual(text("Unknown operator"));
        expect(describe_suggestion("with:5")).toEqual(text("Unknown operator"));
        expect(describe_suggestion("dm:")).toEqual(text("Direct messages with"));
    });

    it("leaves out people and suggestions of several terms", () => {
        expect(describe_suggestion("sender:8")).toBeUndefined();
        expect(describe_suggestion("dm:8")).toBeUndefined();
        expect(describe_suggestion("mentions:8")).toBeUndefined();
        expect(describe_suggestion("is:bogus")).toBeUndefined();
        expect(describe_suggestion("channel:9 topic:lunch")).toBeUndefined();
    });
});

describe("suggestion_parts", () => {
    it("shows valid terms as pills, a search, and the rest as text", () => {
        expect(suggestion_parts("channel:9 lunch sender:", context, read_typed_text(""))).toEqual([
            {kind: "pill", term: {operator: "channel", operand: 9, negated: false}},
            {kind: "search", query: "lunch"},
            {kind: "text", text: "sender:"},
        ]);
    });

    it("shows a channel and its topic as one pill, unless the channel is excluded", () => {
        expect(
            suggestion_parts("channel:9 -topic:lunch has:link", context, read_typed_text("")),
        ).toEqual([
            {kind: "channel_topic", channel_id: 9, topic: "lunch", negated: true},
            {kind: "pill", term: {operator: "has", operand: "link", negated: false}},
        ]);
        expect(
            suggestion_parts("-channel:9 topic:lunch", context, read_typed_text("")),
        ).toHaveLength(2);
        expect(
            suggestion_parts("channel:10 topic:lunch", context, read_typed_text("")),
        ).toHaveLength(2);
    });

    it("shows topic: as the operator until it is typed out", () => {
        expect(suggestion_parts("-topic:", context, read_typed_text("-to"))).toEqual([
            {kind: "text", text: "-topic:"},
        ]);
        expect(suggestion_parts("topic:", context, read_typed_text("topic:"))).toEqual([
            {kind: "pill", term: {operator: "topic", operand: "", negated: false}},
        ]);
    });
});
