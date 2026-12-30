import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import {convert_suggestion_to_term, parse_search_string} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import {date_pill_name, try_match_operand_with_date} from "../../src/search/date_suggestions.ts";
import {get_search_suggestions} from "../../src/search/search_suggestions.ts";
import {make_narrow_url_context} from "../../src/state/narrow_url_context.ts";
import type {User} from "../../src/state/types.ts";
import {build_recency} from "../../src/typeahead/people_ranking.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";

const state = make_app_state({
    current_user_id: 11,
    users: {
        8: make_user({user_id: 8, full_name: "King Hamlet", email: "hamlet@zulip.com"}),
        11: make_user({user_id: 11, full_name: "Iago", email: "iago@zulip.com"}),
        12: make_user({
            user_id: 12,
            full_name: "Othello, the Moor of Venice",
            email: "othello@zulip.com",
        }),
    },
    channels: {
        9: make_channel({stream_id: 9, name: "Denmark"}),
        10: make_channel({stream_id: 10, name: "Verona"}),
    },
    topics: {
        9: [
            {topic: "lunch", max_message_id: 5},
            {topic: "dinner", max_message_id: 3},
        ],
        10: [{topic: "plays", max_message_id: 4}],
    },
});
const context = make_narrow_url_context(state);

const load_channel_topics = vi.fn<(channel_id: number) => void>();

function suggest(
    text: string,
    options: {pill_terms?: NarrowCanonicalTerm[]; narrow?: Narrow} = {},
): string[] {
    return get_search_suggestions({
        pill_terms: options.pill_terms ?? [],
        text,
        narrow: options.narrow,
        state,
        context,
        get_recency: () => build_recency(state),
        load_channel_topics,
    });
}

const channel_9: NarrowCanonicalTerm = {operator: "channel", operand: 9, negated: false};

describe("get_search_suggestions", () => {
    it("offers operators, filters and channels for an empty query", () => {
        expect(suggest("")).toEqual([
            "channels:",
            "channel:",
            "date:",
            "is:dm",
            "is:starred",
            "is:mentioned",
            "is:followed",
            "is:alerted",
            "is:unread",
            "is:muted",
            "is:resolved",
            "-is:resolved",
            "sender:11",
            "channel:9",
            "channel:10",
            "has:link",
            "has:image",
            "has:attachment",
            "has:reaction",
        ]);
    });

    it("suggests the current view first", () => {
        expect(
            suggest("", {narrow: {kind: "topic", channel_id: 9, topic: "lunch"}}).slice(0, 3),
        ).toEqual(["channel:9", "channel:9 topic:lunch", "channels:"]);
        expect(
            suggest("", {
                narrow: {
                    kind: "filter",
                    terms: [{operator: "is", operand: "starred", negated: false}],
                },
            })[0],
        ).toBe("is:starred");
        expect(suggest("", {narrow: {kind: "combined_feed"}}).slice(0, 2)).toEqual([
            "in:home",
            "channels:",
        ]);
    });

    it("completes operators and keywords", () => {
        expect(suggest("s")).toEqual([
            "s",
            "sender:",
            "channels:",
            "channel:",
            "is:starred",
            "sender:11",
        ]);
        expect(suggest("is:st")).toEqual(["is:starred"]);
        expect(suggest("has:im")).toEqual(["has:image"]);
        expect(suggest("-is:").slice(0, 2)).toEqual(["-is:dm", "-is:starred"]);
        expect(suggest("-is:")).not.toContain("--is:resolved");
    });

    it("completes people by name, as one operand", () => {
        expect(suggest("sender:")).toEqual(["sender:11", "sender:8", "sender:12"]);
        expect(suggest("sender:ham")).toEqual(["sender:8"]);
        expect(suggest("sender:King Ha")).toEqual(["sender:8"]);
        expect(suggest("dm:oth")).toEqual(["dm:12"]);
        // Each word typed starts a word of the name.
        expect(suggest("sender:ven")).toEqual(["sender:12"]);
        expect(suggest("sender:enice")).toEqual([]);
        expect(suggest("sender:moor oth")).toEqual(["sender:12"]);
        expect(suggest("mentions:")).toEqual(["mentions:11", "mentions:8", "mentions:12"]);
    });

    it("offers an operator that takes a message id by itself", () => {
        expect(suggest("near:")).toEqual(["near:"]);
        expect(suggest("with:")).toEqual(["with:"]);
        expect(suggest("is:starred -id:")).toEqual(["is:starred -id:"]);
    });

    it("completes deactivated people, but not deleted ones", () => {
        const with_deactivated = make_app_state({
            current_user_id: 11,
            users: {
                11: make_user({user_id: 11, full_name: "Iago"}),
                21: make_user({user_id: 21, full_name: "Zoe Gone", is_active: false}),
                22: make_user({
                    user_id: 22,
                    full_name: "Zoe Deleted",
                    is_active: false,
                    is_deleted: true,
                }),
            },
        });
        const suggest_with_deactivated = (
            text: string,
            pill_terms: NarrowCanonicalTerm[] = [],
        ): string[] =>
            get_search_suggestions({
                pill_terms,
                text,
                narrow: undefined,
                state: with_deactivated,
                context: make_narrow_url_context(with_deactivated),
                get_recency: () => build_recency(with_deactivated),
                load_channel_topics,
            });
        expect(suggest_with_deactivated("sender:zoe")).toEqual(["sender:21"]);
        expect(
            suggest_with_deactivated("zoe", [{operator: "dm", operand: [11], negated: false}]),
        ).toContain("dm:11,21");
    });

    it("prefers the people of the loaded messages, once they are enough", () => {
        const ids = [21, 22, 23, 24, 25, 26];
        const suggest_people = (sender_ids: number[]): string[] => {
            const with_messages = make_app_state({
                current_user_id: 11,
                users: Object.fromEntries(
                    ids.map((id) => [id, make_user({user_id: id, full_name: `Zoe ${id}`})]),
                ),
                messages: Object.fromEntries(
                    sender_ids.map((id) => [id, make_channel_message({id, sender_id: id})]),
                ),
            });
            return get_search_suggestions({
                pill_terms: [],
                text: "sender:zoe",
                narrow: undefined,
                state: with_messages,
                context: make_narrow_url_context(with_messages),
                get_recency: () => build_recency(with_messages),
                load_channel_topics,
            });
        };
        expect(suggest_people(ids.slice(0, 4))).toHaveLength(6);
        expect(suggest_people(ids.slice(0, 5))).toEqual(
            ids.slice(0, 5).map((id) => `sender:${id}`),
        );
    });

    it("completes channels and their topics", () => {
        expect(suggest("channel:Den")).toEqual(["channel:9"]);
        expect(suggest("Denmark")).toEqual(["Denmark", "channel:9"]);
        load_channel_topics.mockClear();
        expect(suggest("channel:Denmark")).toEqual([
            "channel:9",
            "channel:9 topic:dinner",
            "channel:9 topic:lunch",
        ]);
        expect(load_channel_topics).toHaveBeenCalledWith(9);
        expect(suggest("topic:lu")).toEqual(["topic:lu", "channel:9 topic:lunch"]);
        expect(suggest("lunch")).toEqual(["lunch", "channel:9 topic:lunch"]);
    });

    it("goes on suggesting after a negated term", () => {
        expect(suggest("-channel:Denmark -channel:")).toContain("-channel:9 -channel:10");
        expect(suggest("-sender:8 sender:ven")).toEqual(["-sender:8 sender:12"]);
        expect(suggest("-is:starred is:st")).toEqual(["-is:starred is:starred"]);
    });

    it("lists channels in the server's order, by name", () => {
        const with_channels = make_app_state({
            channels: {
                9: make_channel({stream_id: 9, name: "design"}),
                10: make_channel({stream_id: 10, name: "app design"}),
                11: make_channel({stream_id: 11, name: "desktop"}),
                12: make_channel({stream_id: 12, name: "api design"}),
            },
        });
        const suggestions = get_search_suggestions({
            pill_terms: [],
            text: "channel:des",
            narrow: undefined,
            state: with_channels,
            context: make_narrow_url_context(with_channels),
            get_recency: () => build_recency(with_channels),
            load_channel_topics,
        });
        // Those that start with the text go before the others.
        expect(suggestions).toEqual(["channel:9", "channel:11", "channel:12", "channel:10"]);
    });

    it("completes archived channels the user is subscribed to", () => {
        const with_archived = make_app_state({
            archived_channels: {
                21: make_channel({stream_id: 21, name: "Troy", is_archived: true}),
                22: make_channel_info({
                    stream_id: 22,
                    name: "Trojan",
                    is_archived: true,
                    is_web_public: true,
                }),
            },
        });
        const suggest_with_archived = (text: string): string[] =>
            get_search_suggestions({
                pill_terms: [],
                text,
                narrow: undefined,
                state: with_archived,
                context: make_narrow_url_context(with_archived),
                get_recency: () => build_recency(with_archived),
                load_channel_topics,
            });
        expect(suggest_with_archived("channel:tro")).toEqual(["channel:21"]);
        expect(suggest_with_archived("channels:web")).toEqual(["channels:web-public"]);
    });

    it("completes topics of loaded messages, before the channel's topics load", () => {
        const without_topics = make_app_state({
            topics: {},
            channels: {9: make_channel({stream_id: 9, name: "Denmark"})},
            messages: {
                1: make_channel_message({id: 1, stream_id: 9, topic: "castle"}),
                2: make_channel_message({id: 2, stream_id: 9, topic: "castle gate"}),
            },
        });
        expect(
            get_search_suggestions({
                pill_terms: [],
                text: "topic:cas",
                narrow: undefined,
                state: without_topics,
                context: make_narrow_url_context(without_topics),
                get_recency: () => build_recency(without_topics),
                load_channel_topics,
            }),
        ).toEqual(["topic:cas", "channel:9 topic:castle+gate", "channel:9 topic:castle"]);
    });

    it("completes the current channel's topics first, also from a search in it", () => {
        const two_channels = make_app_state({
            topics: {
                9: [{topic: "castle", max_message_id: 1}],
                10: [{topic: "castle gate", max_message_id: 2}],
            },
        });
        const first_topic = (narrow: Narrow | undefined): string | undefined =>
            get_search_suggestions({
                pill_terms: [],
                text: "topic:cas",
                narrow,
                state: two_channels,
                context,
                get_recency: () => build_recency(two_channels),
                load_channel_topics,
            })[1];
        expect(first_topic(undefined)).toBe("channel:9 topic:castle");
        expect(first_topic({kind: "channel", channel_id: 10})).toBe("channel:10 topic:castle+gate");
        expect(
            first_topic({
                kind: "filter",
                terms: [
                    {operator: "channel", operand: 10, negated: false},
                    {operator: "search", operand: "soup", negated: false},
                ],
            }),
        ).toBe("channel:10 topic:castle+gate");
    });

    it("adds to the pills, without one channel pill too many", () => {
        expect(suggest("lu", {pill_terms: [channel_9]})).toEqual([
            "channel:9 lu",
            "channel:9 topic:lunch",
        ]);
        expect(suggest("", {pill_terms: [channel_9]})).not.toContain("channel:9 channel:10");
        expect(suggest("", {pill_terms: [channel_9]}).slice(0, 2)).toEqual([
            "channel:9 date:",
            "channel:9 is:starred",
        ]);
    });

    it("leaves out incompatible suggestions", () => {
        expect(
            suggest("is:", {pill_terms: [{operator: "is", operand: "dm", negated: false}]}),
        ).toEqual([
            "is:dm is:starred",
            "is:dm is:mentioned",
            "is:dm is:alerted",
            "is:dm is:unread",
            "is:dm is:muted",
        ]);
        const sender: NarrowCanonicalTerm = {operator: "sender", operand: 2, negated: false};
        expect(suggest("sent", {pill_terms: [sender]})).toEqual(["sender:2 sent"]);
    });

    it("suggests direct messages in a conversation", () => {
        expect(suggest("", {narrow: {kind: "dm", user_ids: [8]}}).slice(0, 3)).toEqual([
            "is:dm",
            "dm:8",
            "channels:",
        ]);
    });

    it("ranks topics without their resolved prefix", () => {
        const resolved_state = {
            ...state,
            topics: {
                ...state.topics,
                9: [
                    {topic: "lunar plans", max_message_id: 9},
                    {topic: "✔ lunch", max_message_id: 8},
                    {topic: "", max_message_id: 7},
                    {topic: "a lunch", max_message_id: 6},
                ],
            },
        };
        const suggest_in = (text: string, pill_terms = [channel_9]): string[] =>
            get_search_suggestions({
                pill_terms,
                text,
                narrow: undefined,
                state: resolved_state,
                context,
                get_recency: () => build_recency(resolved_state),
                load_channel_topics,
            });
        expect(suggest_in("lunc")).toEqual([
            "channel:9 lunc",
            "channel:9 topic:✔+lunch",
            "channel:9 topic:a+lunch",
        ]);
        // General chat, the empty topic, sorts first.
        expect(suggest_in("channel:Denmark", [])).toEqual([
            "channel:9",
            "channel:9 topic:",
            "channel:9 topic:a+lunch",
            "channel:9 topic:lunar+plans",
            "channel:9 topic:✔+lunch",
        ]);
    });

    it("suggests spectators nothing about their own messages", () => {
        const suggest_to_spectator = (text: string): string[] =>
            get_search_suggestions({
                pill_terms: [],
                text,
                narrow: undefined,
                state: {...state, is_spectator: true},
                context,
                load_channel_topics,
                get_recency: () => build_recency(state),
            });
        const all = suggest_to_spectator("");
        expect(all).toContain("channel:9");
        expect(all).toContain("is:resolved");
        for (const suggestion of ["is:dm", "is:starred", "is:unread", "sender:11"]) {
            expect(all).not.toContain(suggestion);
        }
        expect(suggest_to_spectator("ham")).toContain("sender:8");
        expect(suggest_to_spectator("ham")).not.toContain("dm:8");
        expect(suggest_to_spectator("channels")).not.toContain("channels:public");
    });

    it("suggests people to add to a direct message pill", () => {
        const group_state = {
            ...state,
            users: {
                ...state.users,
                13: make_user({user_id: 13, full_name: "Cordelia, Lear's daughter"}),
            },
            recent_dm_conversations: {"8,12": 50},
        };
        const suggest_group = (text: string, pill_terms: NarrowCanonicalTerm[]): string[] =>
            get_search_suggestions({
                pill_terms,
                text,
                narrow: undefined,
                state: group_state,
                context: make_narrow_url_context(group_state),
                get_recency: () => build_recency(state),
                load_channel_topics,
            });
        const dm_8: NarrowCanonicalTerm = {operator: "dm", operand: [8], negated: false};
        // The pill is replaced, and the recent group comes first.
        expect(suggest_group("", [dm_8]).slice(0, 3)).toEqual(["dm:8,12", "dm:8,13", "dm:8 date:"]);
        expect(suggest_group("cor", [dm_8]).slice(0, 2)).toEqual(["dm:8 cor", "dm:8,13"]);
        expect(
            suggest_group("", [{operator: "dm-including", operand: [8], negated: false}])[0],
        ).toBe("dm-including:8,12");
    });

    it("goes on searching direct messages after an excluded one", () => {
        expect(suggest("-dm:ham")).toContain("is:dm -dm:8");
        expect(suggest("", {pill_terms: [{operator: "dm", operand: [8], negated: true}]})[0]).toBe(
            "-dm:8 is:dm -dm:8,12",
        );
    });

    it("adds people to a direct message only while it can", () => {
        const dm = (...user_ids: number[]): NarrowCanonicalTerm => ({
            operator: "dm",
            operand: user_ids,
            negated: false,
        });
        // The text is another operator now.
        expect(suggest("is:st", {pill_terms: [dm(8)]})).toEqual(["dm:8 is:starred"]);
        // Someone the client does not know.
        expect(suggest("oth", {pill_terms: [dm(99)]})).not.toContain("dm:99,12");
    });

    it("finds a person by id", () => {
        expect(suggest("sender:12")).toContain("sender:12");
    });

    it("leaves out the topics of an excluded channel", () => {
        const pill_terms: NarrowCanonicalTerm[] = [
            {operator: "channel", operand: 9, negated: true},
        ];
        const suggestions = suggest("topic:", {pill_terms});
        expect(suggestions).toContain("-channel:9 channel:10 topic:plays");
        expect(suggestions).not.toContain("-channel:9 channel:9 topic:lunch");
    });

    it("suggests no view for a search without terms", () => {
        expect(suggest("", {narrow: {kind: "filter", terms: []}})).toEqual(suggest(""));
    });

    it("stops at as many as the web app", () => {
        const many_channels = make_app_state({
            channels: Object.fromEntries(
                Array.from({length: 60}, (_value, index) => [
                    index + 1,
                    make_channel({stream_id: index + 1, name: `lab ${index}`}),
                ]),
            ),
        });
        const suggestions = get_search_suggestions({
            pill_terms: [],
            text: "",
            narrow: undefined,
            state: many_channels,
            context: make_narrow_url_context(many_channels),
            get_recency: () => build_recency(many_channels),
            load_channel_topics,
        });
        expect(suggestions).toHaveLength(50);
    });

    it("matches channel and topic names with spaces", () => {
        const words_state = {
            ...state,
            channels: {
                ...state.channels,
                20: make_channel({stream_id: 20, name: "core"}),
                21: make_channel({stream_id: 21, name: "core team"}),
                22: make_channel({stream_id: 22, name: "the core team"}),
                7: make_channel({stream_id: 7, name: "Venice"}),
                30: make_channel({stream_id: 30, name: "release-7"}),
                31: make_channel({stream_id: 31, name: "7th floor"}),
            },
            topics: {
                9: [
                    {topic: "old release notes", max_message_id: 9},
                    {topic: "✔ release notes 2", max_message_id: 8},
                    {topic: "release notes", max_message_id: 7},
                ],
            },
        };
        const suggest_words = (text: string, pill_terms: NarrowCanonicalTerm[] = []): string[] =>
            get_search_suggestions({
                pill_terms,
                text,
                narrow: undefined,
                state: words_state,
                context: make_narrow_url_context(words_state),
                get_recency: () => build_recency(state),
                load_channel_topics,
            });
        // The names that start with the words, then the channel and a
        // text search, then the names that only match them.
        expect(suggest_words("channel:core te")).toEqual([
            "channel:21",
            "channel:20 te",
            "channel:22",
        ]);
        expect(suggest_words("topic:release no", [channel_9])).toEqual([
            "channel:9 topic:✔+release+notes+2",
            "channel:9 topic:release+notes",
            "channel:9 topic:release no",
            "channel:9 topic:old+release+notes",
        ]);
        // After other terms, and for a name that no channel has.
        expect(suggest_words("is:starred channel:core te")).toEqual([
            "is:starred channel:21",
            "is:starred channel:20 te",
            "is:starred channel:22",
        ]);
        expect(suggest_words("channel:the co").slice(0, 2)).toEqual(["channel:22", "co"]);
        // A channel's id finds names that start with it.
        const venice = suggest_words("channel:Venice");
        expect(venice.slice(0, 2)).toEqual(["channel:7", "channel:31"]);
        expect(venice).not.toContain("channel:30");
        // After a channel, the words may start a new operator.
        expect(suggest_words("channel:Denmark h").slice(0, 6)).toEqual([
            "channel:9 has:link",
            "channel:9 has:image",
            "channel:9 has:attachment",
            "channel:9 has:reaction",
            "channel:9 h",
            "channel:9 sender:8",
        ]);
    });

    it("keeps valid terms typed before the last one", () => {
        expect(suggest("is:starred has:li")).toEqual(["is:starred has:link"]);
    });
});

describe("get_search_suggestions, as in Zulip's tests", () => {
    const me = make_user({user_id: 41, full_name: "Me Myself"});
    const bob = make_user({user_id: 42, full_name: "Bob Roberts"});
    const ted = make_user({user_id: 101, full_name: "Ted Smith"});
    const alice = make_user({user_id: 102, full_name: "Alice Ignore"});
    const jeff = make_user({user_id: 103, full_name: "Jeff Zoolipson"});

    // An organization with these people and more, and channels as
    // their ids and names.
    function make_suggest(
        options: {
            channels?: Record<number, string>;
            topics?: Record<number, string[]>;
            more_users?: User[];
            narrow?: Narrow;
        } = {},
    ): (text: string, pills?: string) => string[] {
        const users = [me, bob, ted, alice, jeff, ...(options.more_users ?? [])];
        const people_state = make_app_state({
            current_user_id: me.user_id,
            users: Object.fromEntries(users.map((user) => [user.user_id, user])),
            channels: Object.fromEntries(
                Object.entries(options.channels ?? {}).map(([id, name]) => [
                    id,
                    make_channel({stream_id: Number(id), name}),
                ]),
            ),
            // Newest first.
            topics: Object.fromEntries(
                Object.entries(options.topics ?? {}).map(([id, topics]) => [
                    id,
                    topics.map((topic, i) => ({topic, max_message_id: 100 - i})),
                ]),
            ),
        });
        const people_context = make_narrow_url_context(people_state);
        return (text, pills = "") =>
            get_search_suggestions({
                pill_terms: parse_search_string(pills).map((term) =>
                    convert_suggestion_to_term(term, people_context)!,
                ),
                text,
                narrow: options.narrow,
                state: people_state,
                context: people_context,
                get_recency: () => build_recency(people_state),
                load_channel_topics,
            });
    }

    it.each([
        ["sender:Ted Smith", ["sender:101"]],
        ["mentions:Ted Smith", ["mentions:101"]],
        ["dm:Ted Smith", ["dm:101"]],
        ["dm-including:Ted Smith", ["dm-including:101"]],
        ["dm:Ted Smith, Alice Ignore", ["dm:101,102"]],
        ["dm:Ted Smith,Alice Ignore", ["dm:101,102"]],
        ["dm-including:Ted Smith, Alice Ignore", ["dm-including:101,102"]],
        ["dm-including:Ted Smith,Alice Ignore", ["dm-including:101,102"]],
        ["Ted ", ["Ted", "dm:101", "sender:101", "dm-including:101", "mentions:101"]],
        ["sender:ted sm", ["sender:101"]],
        ["sender:nobody@tulip.com new", []],
        ["dm:invalid@zulip.com,Smit", []],
        ["-sender:te", ["-sender:101"]],
        ["-dm:t", ["is:dm -dm:101"]],
    ])("completes full names in %s", (text, expected) => {
        expect(make_suggest()(text)).toEqual(expected);
    });

    it.each([
        ["is:dm", ["is:dm", "dm:102", "dm:42", "dm:103", "dm:41", "dm:101"]],
        ["is:private", ["is:dm", "dm:102", "dm:42", "dm:103", "dm:41", "dm:101"]],
        ["is:pr", ["is:dm"]],
        ["pm-with", ["pm-with", "dm:"]],
        ["pm-with:t", ["dm:101"]],
        ["from:101", ["sender:101"]],
        ["from", ["from", "sender:", "sender:41"]],
        ["-from", ["-from", "-sender:", "-sender:41"]],
        ["is:unread from:ted", ["is:unread sender:101"]],
        ["st", ["st", "channels:", "channel:", "is:starred"]],
        ["sent", ["sent", "sender:41"]],
        ["-sent", ["-sent", "-sender:41"]],
    ])("knows the earlier and other names in %s", (text, expected) => {
        expect(make_suggest()(text)).toEqual(expected);
    });

    it.each([
        ["fred", ["fred"]],
        ["has:attachment has:attachment", ["has:attachment"]],
        ["is:dm near:3", ["is:dm near:3"]],
        ["dm:101 near:3", ["dm:101 near:3"]],
        ["is:alerted sender:101", ["is:alerted sender:101"]],
        [
            "is:starred has:link is:dm al",
            [
                "is:starred has:link is:dm al",
                "is:starred has:link is:dm is:alerted",
                "is:starred has:link is:dm dm:102",
                "is:starred has:link is:dm sender:102",
                "is:starred has:link is:dm dm-including:102",
                "is:starred has:link is:dm mentions:102",
            ],
        ],
        ["-h", ["-h", "-has:link", "-has:image", "-has:attachment", "-has:reaction"]],
        ["ch", ["ch", "channels:", "channel:"]],
        ["-s", ["-s", "-sender:", "-channels:", "-channel:", "-sender:41"]],
    ])("goes on after the terms before in %s", (text, expected) => {
        expect(make_suggest()(text)).toEqual(expected);
    });

    it("suggests more names than the one typed in full", () => {
        const suggest_johns = make_suggest({
            more_users: [
                make_user({user_id: 200, full_name: "John"}),
                make_user({user_id: 201, full_name: "John Doe"}),
            ],
        });
        expect(suggest_johns("dm:joh")).toEqual(["dm:200", "dm:201"]);
        expect(suggest_johns("dm:John")).toEqual(["dm:200", "dm:201"]);
        expect(suggest_johns("dm:John Do")).toEqual(["dm:201"]);
    });

    it("adds to a group conversation, but not the user themselves", () => {
        const suggest_group = make_suggest({channels: {66: "misc"}});
        expect(suggest_group("alice", "dm:42")).toEqual([
            "dm:42 alice",
            "dm:42,102",
            "dm:42 sender:102",
            "dm:42 dm-including:102",
            "dm:42 mentions:102",
        ]);
        expect(suggest_group("alice", "pm-with:42")[1]).toBe("dm:42,102");
        expect(suggest_group("my", "dm:101")).toEqual([
            "dm:101 my",
            "dm:101 sender:41",
            "dm:101 dm-including:41",
            "dm:101 mentions:41",
        ]);
        expect(suggest_group("Smit", "is:starred has:link dm:42")[1]).toBe(
            "is:starred has:link dm:42,101",
        );
        // No direct message is in a channel.
        expect(suggest_group("channel:66 has:link dm:42,Smit")).toEqual([]);
    });

    it("finds names with diacritics without typing them", () => {
        const terry = make_user({user_id: 202, full_name: "Bob Térry"});
        const suggest_terry = make_suggest({more_users: [terry]});
        expect(suggest_terry("te")).toEqual([
            "te",
            "dm:202",
            "dm:101",
            "sender:202",
            "sender:101",
            "dm-including:202",
            "dm-including:101",
            "mentions:202",
            "mentions:101",
        ]);
    });

    it("matches the start of any word of a channel's name", () => {
        const channels = {1: "project-design-planning", 2: "web_design", 3: "team/design"};
        const suggest_design = make_suggest({channels});
        const all = ["channel:1", "channel:3", "channel:2"];
        expect(suggest_design("design")).toEqual(["design", ...all]);
        expect(suggest_design("channel:DES")).toEqual(all);
        expect(suggest_design("-channel:DES")).toEqual(all.map((term) => `-${term}`));
        expect(suggest_design("channel:design-plan")).toEqual(["channel:1"]);
        expect(suggest_design("channel:dés")).toEqual(all);
        expect(suggest_design("esign")).toEqual(["esign"]);
        // Names that start with the text go first.
        expect(make_suggest({channels: {...channels, 4: "design reviews"}})("channel:des")).toEqual(
            ["channel:4", ...all],
        );
    });

    it("suggests more channels than the one typed in full", () => {
        const suggest_core = make_suggest({channels: {1: "core", 2: "core team", 3: "dev-core"}});
        const all = ["channel:1", "channel:2", "channel:3"];
        expect(suggest_core("channel:core")).toEqual(all);
        expect(suggest_core("channel:cor")).toEqual(all);
        // A space at the end changes nothing.
        expect(suggest_core("channel:core ")).toEqual(all);
    });

    it("reads a number as a channel's id and as the start of a name", () => {
        const channels = {7: "Venice", 8: "7th floor", 9: "release-7"};
        expect(make_suggest({channels})("channel:7")).toEqual(["channel:7", "channel:8"]);
        expect(make_suggest({channels})("channel:7th")).toEqual(["channel:8"]);
        expect(make_suggest({channels})("channel:7th fl")).toEqual(["channel:8", "fl"]);
        // A name that goes on matches better than the id.
        expect(
            make_suggest({channels: {...channels, 10: "Venice beach"}})("channel:Venice"),
        ).toEqual(["channel:7", "channel:10", "channel:8"]);
        expect(
            make_suggest({channels: {15: "lobby", 16: "15 test", 17: "release-15 test"}})(
                "channel:15 test",
            ),
        ).toEqual(["channel:16", "channel:15 test"]);
    });

    it("reads words after a channel as its name, an operator or text", () => {
        const suggest_words = make_suggest({
            channels: {
                1: "automated",
                2: "automated testing",
                3: "Q1 automated testing",
                4: "deploy",
                5: "deploy hooks",
            },
            topics: {1: ["release prep"]},
        });
        expect(suggest_words("channel:automated testing")).toEqual([
            "channel:2",
            "channel:1 testing",
            "channel:3",
        ]);
        expect(suggest_words("channel:Q1 automated")).toEqual([
            "channel:3",
            "automated",
            "channel:1",
            "channel:2",
        ]);
        expect(suggest_words("channel:nonexistent foo")).toEqual(["foo"]);
        expect(suggest_words("channel:automated nonexistent")).toEqual(["channel:1 nonexistent"]);
        expect(suggest_words("channel:automated release")).toEqual([
            "channel:1 release",
            "channel:1 topic:release+prep",
        ]);
        expect(suggest_words("channel:automated se")).toEqual([
            "channel:1 sender:",
            "channel:1 sender:41",
            "channel:1 se",
        ]);
        // The name of a channel is likelier than a new operator.
        expect(suggest_words("channel:deploy h")).toEqual([
            "channel:5",
            "channel:4 has:link",
            "channel:4 has:image",
            "channel:4 has:attachment",
            "channel:4 has:reaction",
            "channel:4 h",
        ]);
        // No second channel, and none in direct messages.
        expect(suggest_words("channel:automated testing", "channel:1")).toEqual([
            "channel:1 testing",
        ]);
        expect(suggest_words("channel:automated testing", "is:dm")).toEqual([
            "is:dm channel:1 testing",
        ]);
    });

    it("takes quotes around a channel's name, closed or not", () => {
        const suggest_help = make_suggest({channels: {1: "office", 2: "dev help"}});
        expect(suggest_help('channel:"dev he"')).toEqual(["channel:2"]);
        expect(suggest_help('channel:"dev h')).toEqual(["channel:2"]);
    });

    it("reads words after a topic as its name, an operator or text", () => {
        const suggest_topics = make_suggest({
            channels: {1: "releases"},
            topics: {1: ["✔ release docs", "release hotfix", "release notes"]},
        });
        expect(suggest_topics("topic:release notes")).toEqual([
            "channel:1 topic:release+notes",
            "topic:release notes",
        ]);
        expect(suggest_topics("topic:release h")).toEqual([
            "channel:1 topic:release+hotfix",
            "topic:release has:link",
            "topic:release has:image",
            "topic:release has:attachment",
            "topic:release has:reaction",
            "topic:release h",
        ]);
        expect(suggest_topics("topic:release docs")).toEqual([
            "channel:1 topic:✔+release+docs",
            "topic:release docs",
        ]);
        expect(suggest_topics("topic:release notes", "is:dm")).toEqual([
            "is:dm topic:release notes",
        ]);
    });

    it("finds the best topic of another channel beside many of this one", () => {
        const old_topics = Array.from({length: 10}, (_, i) => `old release notes ${10 - i}`);
        const suggest_topics = make_suggest({
            channels: {1: "core team", 2: "releases"},
            topics: {1: old_topics, 2: ["release notes"]},
            narrow: {kind: "channel", channel_id: 1},
        });
        expect(suggest_topics("topic:release notes")).toEqual([
            "channel:2 topic:release+notes",
            "topic:release notes",
            ...old_topics.map((topic) => `channel:1 topic:${topic.replaceAll(" ", "+")}`),
        ]);
    });

    it("lists the ten newest topics by name for no text", () => {
        const topics = {
            5: ["test", "✔ team work", "✔ ice cream", "ignore", "team"],
            6: ["tower", "talks", "trap", "c", "b", "a", "REXX"],
        };
        const channels = {5: "office", 6: "devel"};
        const suggest_topics = make_suggest({channels, topics});
        expect(suggest_topics("topic:")).toEqual([
            "topic:",
            "channel:6 topic:b",
            "channel:6 topic:c",
            "channel:5 topic:✔+ice+cream",
            "channel:5 topic:ignore",
            "channel:6 topic:talks",
            "channel:5 topic:team",
            "channel:5 topic:✔+team+work",
            "channel:5 topic:test",
            "channel:6 topic:tower",
            "channel:6 topic:trap",
        ]);
        expect(suggest_topics("channel:6 -topic:re")).toEqual([
            "channel:6 -topic:re",
            "channel:6 -topic:REXX",
        ]);
        expect(suggest_topics("topic:", "-channel:5 -channel:6")).toEqual([
            "-channel:5 -channel:6 topic:",
        ]);
        for (const text of [
            "topic:staplers channel:5",
            "is:dm channel:6 topic:",
            "topic:REXX channel:6 topic:",
        ]) {
            expect(suggest_topics(text)).toEqual([text]);
        }
        expect(suggest_topics("channel:foobar")).toEqual([]);
        expect(suggest_topics("hello channel:foobar")).toEqual([]);
        expect(suggest_topics("hello channel:")).toEqual(["hello channel:6", "hello channel:5"]);
    });

    it("suggests no view of a channel the client does not know", () => {
        const channels = {1: "office"};
        const in_channel = (channel_id: number): string[] =>
            make_suggest({channels, narrow: {kind: "topic", channel_id, topic: "lunch"}})("");
        expect(in_channel(1)).toContain("channel:1 topic:lunch");
        expect(in_channel(404)).toEqual(make_suggest({channels})(""));
    });
});

describe("date suggestions", () => {
    beforeEach(() => {
        vi.useFakeTimers({now: new Date(2026, 2, 31, 12)});
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("offers the default dates, and completes typed ones", () => {
        expect(suggest("date:")).toEqual([
            "date:2026-03-31",
            "date:2026-03-30",
            "date:2026-03-29",
            "date:2026-03-24",
            "date:2026-02-28",
        ]);
        expect(suggest("date:yes")).toEqual(["date:2026-03-30"]);
        expect(suggest("date:a ")).toEqual(["date:2026-03-24", "date:2026-02-28"]);
        expect(suggest("date:2026-02")).toEqual(["date:2026-02-01", "date:2026-02-28"]);
        expect(suggest("date:2025-1")).toEqual(["date:2025-10-01"]);
        expect(suggest("today")).toEqual(["today", "date:2026-03-31"]);
        expect(suggest("dat")).toContain("date:");
    });

    it("leaves out a date with a date or a near, and negated dates", () => {
        const date: NarrowCanonicalTerm = {operator: "date", operand: "2026-03-01", negated: false};
        const near: NarrowCanonicalTerm = {operator: "near", operand: 5, negated: false};
        expect(suggest("date:", {pill_terms: [date]})).toEqual([]);
        expect(suggest("dat", {pill_terms: [near]})).toEqual(["near:5 dat"]);
        expect(suggest("nea", {pill_terms: [date]})).not.toContain("date:2026-03-01 near:");
        expect(suggest("-date:")).toEqual([]);
        expect(suggest("-dat")).not.toContain("-date:");
    });
});

describe("try_match_operand_with_date", () => {
    it("matches the target while it can, then pads", () => {
        const target = new Date(2026, 11, 3);
        expect(try_match_operand_with_date("", target)).toBeUndefined();
        expect(try_match_operand_with_date("2", target)).toEqual(new Date(2026, 11, 3));
        expect(try_match_operand_with_date("2026-0", target)).toEqual(new Date(2026, 0, 1));
        expect(try_match_operand_with_date("2024-1-", target)).toEqual(new Date(2024, 9, 1));
        expect(try_match_operand_with_date("1969", target)).toBeUndefined();
        expect(try_match_operand_with_date("2026-13", target)).toBeUndefined();
    });
});

describe("date_pill_name", () => {
    it("names the default dates, but the day before yesterday", () => {
        const now = new Date(2026, 2, 31, 12);
        expect(date_pill_name("2026-03-31", now)).toBe("today");
        expect(date_pill_name("2026-03-30", now)).toBe("yesterday");
        expect(date_pill_name("2026-03-29", now)).toBeUndefined();
        expect(date_pill_name("2026-03-24", now)).toBe("a_week_ago");
        expect(date_pill_name("2026-02-28", now)).toBe("a_month_ago");
        expect(date_pill_name("2026-03-01", now)).toBeUndefined();
        expect(date_pill_name("2026-3-1", now)).toBeUndefined();
    });
});
