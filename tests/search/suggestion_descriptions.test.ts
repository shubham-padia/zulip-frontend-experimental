import {describe, expect, it} from "vitest";

import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {
    ReadSuggestion,
    SuggestionDescription,
} from "../../src/search/suggestion_descriptions.ts";
import {
    is_typing_topic_operator,
    read_suggestion,
} from "../../src/search/suggestion_descriptions.ts";
import {search_term_context as context} from "../fixtures/search_terms.ts";

const text = (value: string): {kind: "text"; text: string} => ({kind: "text", text: value});

function read(
    search_string: string,
    {
        pills = [],
        typed = search_string,
        sees_all_public_channels = true,
    }: {pills?: NarrowCanonicalTerm[]; typed?: string; sees_all_public_channels?: boolean} = {},
): ReadSuggestion {
    return read_suggestion({
        search_string,
        pills,
        context,
        is_typing_topic: is_typing_topic_operator(typed),
        sees_all_public_channels,
    });
}

const describe_suggestion = (
    search_string: string,
    options?: Parameters<typeof read>[1],
): SuggestionDescription[] => read(search_string, options).parts.map((part) => part.description);

describe("read_suggestion", () => {
    it("says what a one-term suggestion searches for", () => {
        expect(describe_suggestion("lunch plans")).toEqual([
            {kind: "search", query: "lunch plans"},
        ]);
        expect(describe_suggestion("is:starred")).toEqual([text("Starred messages")]);
        expect(describe_suggestion("-is:starred")).toEqual([text("Exclude starred messages")]);
        expect(describe_suggestion("-is:resolved")).toEqual([text("Unresolved topics")]);
        expect(describe_suggestion("in:home")).toEqual([text("Messages in home")]);
        expect(describe_suggestion("-in:home")).toEqual([text("Exclude messages in home")]);
        expect(describe_suggestion("-has:link")).toEqual([text("Exclude messages with links")]);
        expect(describe_suggestion("sender:11")).toEqual([text("Messages you sent")]);
        expect(describe_suggestion("-sender:11")).toEqual([text("Exclude messages you sent")]);
        expect(describe_suggestion("channels:public")).toEqual([text("All public channels")]);
        expect(describe_suggestion("near:42")).toEqual([text("Messages around 42")]);
        expect(describe_suggestion("id:42")).toEqual([text("Message ID 42")]);
        expect(describe_suggestion("date:")).toEqual([
            text("Messages sent around a specific date"),
        ]);
        expect(describe_suggestion("date:2026-03-05")).toEqual([
            text("Messages sent around March 5, 2026"),
        ]);
        expect(describe_suggestion("channel:9")).toEqual([
            {kind: "channel", channel_id: 9, negated: false},
        ]);
        expect(describe_suggestion("-topic:", {typed: "-to"})).toEqual([text("Exclude topic")]);
        expect(describe_suggestion("-topic:lunch")).toEqual([
            {kind: "topic", topic: "lunch", channel_id: undefined, negated: true},
        ]);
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
        expect(describe_suggestion(search_string)).toEqual([text(description)]);
        expect(describe_suggestion(`-${search_string}`)).toEqual([text(negated)]);
    });

    it("tells guests that they see only some public channels", () => {
        const describe_for_guest = (search_string: string): SuggestionDescription[] =>
            describe_suggestion(search_string, {sees_all_public_channels: false});
        expect(describe_for_guest("channels:public")).toEqual([
            text("All public channels that you can view"),
        ]);
        expect(describe_for_guest("-channels:public")).toEqual([
            text("Exclude all public channels that you can view"),
        ]);
        expect(describe_for_guest("channels:web-public")).toEqual([
            text("All web-public channels"),
        ]);
    });

    it("describes an operator to fill in", () => {
        expect(describe_suggestion("sender:")).toEqual([text("Sent by")]);
        expect(describe_suggestion("-channel:")).toEqual([
            text("Exclude messages in a specific channel"),
        ]);
        expect(describe_suggestion("channels:")).toEqual([text("Channel type")]);
        expect(describe_suggestion("topic:", {typed: "to"})).toEqual([text("Topic")]);
        expect(describe_suggestion("topic:")).toEqual([
            {kind: "topic", topic: "", channel_id: undefined, negated: false},
        ]);
        expect(describe_suggestion("id:")).toEqual([text("Message ID")]);
        expect(describe_suggestion("with:")).toEqual([text("Unknown operator")]);
        expect(describe_suggestion("with:5")).toEqual([text("Unknown operator")]);
        expect(describe_suggestion("dm:")).toEqual([text("Direct messages with")]);
    });

    it.each(["dm", "dm-including", "sender", "mentions"] as const)(
        "names the people of %s",
        (operator) => {
            for (const negated of [false, true]) {
                expect(describe_suggestion(`${negated ? "-" : ""}${operator}:8`)).toEqual([
                    {kind: "people", operator, user_ids: [8], negated},
                ]);
            }
        },
    );

    it("shows what is not valid as it was typed", () => {
        expect(describe_suggestion("is:bogus")).toEqual([text("is:bogus")]);
        expect(describe_suggestion("sender:nobody")).toEqual([text("sender:nobody")]);
    });

    it("describes each filter, and a topic with its channel", () => {
        const {parts, filters} = read("channel:9 topic:lunch has:link plans");
        expect(parts.map((part) => part.description)).toEqual([
            {kind: "topic", topic: "lunch", channel_id: 9, negated: false},
            text("Messages with links"),
            {kind: "search", query: "plans"},
        ]);
        // The filters can't say the words.
        expect(filters).toEqual([]);
        expect(
            read("channel:9 topic:lunch has:link").filters.map((filter) => filter.operator),
        ).toEqual(["channel", "topic", "has"]);
        // Excluded channels and topics are not a place.
        expect(describe_suggestion("channel:9 -topic:lunch")).toEqual([
            {kind: "channel", channel_id: 9, negated: false},
            {kind: "topic", topic: "lunch", channel_id: undefined, negated: true},
        ]);
        expect(describe_suggestion("-channel:9 topic:lunch")).toEqual([
            {kind: "channel", channel_id: 9, negated: true},
            {kind: "topic", topic: "lunch", channel_id: undefined, negated: false},
        ]);
    });

    it("leaves out the pills, but knows their channel", () => {
        const pills: NarrowCanonicalTerm[] = [
            {operator: "channel", operand: 9, negated: false},
            {operator: "is", operand: "starred", negated: false},
        ];
        const {parts, filters} = read("channel:9 is:starred topic:lunch", {pills});
        expect(parts.map((part) => part.description)).toEqual([
            {kind: "topic", topic: "lunch", channel_id: 9, negated: false},
        ]);
        expect(filters.map((filter) => filter.operator)).toEqual(["topic"]);
        // It says what it searches for even with nothing to add.
        expect(describe_suggestion("is:starred", {pills})).toEqual([text("Starred messages")]);
    });
});
