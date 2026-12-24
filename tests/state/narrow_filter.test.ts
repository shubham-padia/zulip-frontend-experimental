// @vitest-environment jsdom

import {describe, expect, it} from "vitest";

import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import {
    can_apply_locally,
    contains_no_partial_conversations,
    message_matches_narrow,
    narrow_from_key,
    narrow_terms,
    place_matches_narrow,
} from "../../src/state/narrow_filter.ts";
import {narrow_key} from "../../src/state/narrow_key.ts";
import type {Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";

const state = make_app_state({
    channels: {
        9: make_channel({stream_id: 9, name: "Denmark"}),
        10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
    },
    user_topics: make_user_topics({
        9: {dinner: "muted"},
        10: {plays: "unmuted", acts: "followed"},
    }),
});

const narrows: Narrow[] = [
    {kind: "combined_feed"},
    {kind: "channel", channel_id: 9},
    {kind: "topic", channel_id: 9, topic: "lunch"},
    {kind: "topic", channel_id: 9, topic: "a: b"},
    {kind: "dm", user_ids: [8]},
    {kind: "dm", user_ids: [8, 12]},
    {kind: "mentions"},
    {kind: "starred"},
    {kind: "my_reactions"},
];

describe("narrow_terms", () => {
    it("sends filter terms, negated only when they are", () => {
        expect(
            narrow_terms(
                {
                    kind: "filter",
                    terms: [
                        {operator: "search", operand: "lunch", negated: false},
                        {operator: "sender", operand: 8, negated: true},
                    ],
                },
                11,
            ),
        ).toEqual([
            {operator: "search", operand: "lunch"},
            {operator: "sender", operand: 8, negated: true},
        ]);
    });

    it("sends one person per dm-including term, all that the server takes", () => {
        expect(
            narrow_terms(
                {
                    kind: "filter",
                    terms: [{operator: "dm-including", operand: [8, 12], negated: false}],
                },
                11,
            ),
        ).toEqual([
            {operator: "dm-including", operand: 8},
            {operator: "dm-including", operand: 12},
        ]);
    });

    it("leaves out a date, which is the fetch's anchor", () => {
        expect(
            narrow_terms(
                {
                    kind: "filter",
                    terms: [
                        {operator: "channel", operand: 9, negated: false},
                        {operator: "date", operand: "2024-01-01", negated: false},
                    ],
                },
                11,
            ),
        ).toEqual([{operator: "channel", operand: 9}]);
    });

    it("uses channel ids, topics and user ids", () => {
        expect(narrows.map((narrow) => narrow_terms(narrow, 11))).toEqual([
            [{operator: "in", operand: "home"}],
            [{operator: "channel", operand: 9}],
            [
                {operator: "channel", operand: 9},
                {operator: "topic", operand: "lunch"},
            ],
            [
                {operator: "channel", operand: 9},
                {operator: "topic", operand: "a: b"},
            ],
            [{operator: "dm", operand: [8]}],
            [{operator: "dm", operand: [8, 12]}],
            [{operator: "is", operand: "mentioned"}],
            [{operator: "is", operand: "starred"}],
            [
                {operator: "has", operand: "reaction"},
                {operator: "sender", operand: 11},
            ],
        ]);
    });
});

describe("narrow_from_key", () => {
    it("inverts narrow_key, with topics in lower case", () => {
        for (const narrow of narrows) {
            expect(narrow_from_key(narrow_key(narrow), 11)).toEqual(narrow);
        }
        expect(
            narrow_from_key(narrow_key({kind: "topic", channel_id: 9, topic: "Lunch"}), 11),
        ).toEqual({kind: "topic", channel_id: 9, topic: "lunch"});
    });

    it("inverts narrow_key for filter narrows", () => {
        const filter: Narrow = {
            kind: "filter",
            terms: [
                {operator: "is", operand: "starred", negated: false},
                {operator: "dm-including", operand: [8], negated: true},
                {operator: "date", operand: "2024-01-01", negated: false},
            ],
        };
        expect(narrow_from_key(narrow_key(filter), 11)).toEqual(filter);
    });

    it("rejects unknown keys", () => {
        expect(narrow_from_key("search:lunch", 11)).toBeUndefined();
        expect(narrow_from_key("filter:not json", 11)).toBeUndefined();
        expect(narrow_from_key('filter:[{"operator":"bogus"}]', 11)).toBeUndefined();
        // A filter key for a conversation narrow is not one narrow_key
        // makes.
        expect(
            narrow_from_key('filter:[{"operator":"channel","operand":9,"negated":false}]', 11),
        ).toBeUndefined();
    });
});

describe("message_matches_narrow", () => {
    const lunch = make_channel_message({id: 1, stream_id: 9, topic: "Lunch"});
    const muted = make_channel_message({id: 2, stream_id: 10, topic: "lunch"});
    const unsubscribed = make_channel_message({id: 3, stream_id: 99, topic: "lunch"});
    const dm = make_direct_message({id: 4, recipient_ids: [8, 11]});
    const group_dm = make_direct_message({id: 5, recipient_ids: [8, 11, 12]});
    const self_dm = make_direct_message({id: 6, recipient_ids: [11]});

    function matching_ids(narrow: Narrow): number[] {
        return [lunch, muted, unsubscribed, dm, group_dm, self_dm]
            .filter((message) => message_matches_narrow(message, narrow, state))
            .map((message) => message.id);
    }

    it("leaves muted channels out of the combined feed", () => {
        expect(matching_ids({kind: "combined_feed"})).toEqual([1, 3, 4, 5, 6]);
    });

    it("follows topic visibility policies in the combined feed", () => {
        const in_feed = (stream_id: number, topic: string): boolean =>
            message_matches_narrow(
                make_channel_message({id: 7, stream_id, topic}),
                {kind: "combined_feed"},
                state,
            );
        expect(in_feed(9, "Dinner")).toBe(false);
        expect(in_feed(10, "Plays")).toBe(true);
        expect(in_feed(10, "acts")).toBe(true);
        expect(in_feed(10, "scenes")).toBe(false);
    });

    it("matches a channel by id", () => {
        expect(matching_ids({kind: "channel", channel_id: 10})).toEqual([2]);
    });

    it("matches a topic ignoring case", () => {
        expect(matching_ids({kind: "topic", channel_id: 9, topic: "LUNCH"})).toEqual([1]);
        expect(matching_ids({kind: "topic", channel_id: 9, topic: "dinner"})).toEqual([]);
    });

    it("matches the exact set of direct message participants", () => {
        expect(matching_ids({kind: "dm", user_ids: [8]})).toEqual([4]);
        expect(matching_ids({kind: "dm", user_ids: [8, 12]})).toEqual([5]);
        expect(matching_ids({kind: "dm", user_ids: [11]})).toEqual([6]);
    });

    it("matches mentions, stars and reactions to the user's messages", () => {
        const reaction = {
            emoji_name: "smile",
            emoji_code: "1f642",
            reaction_type: "unicode_emoji" as const,
            user_id: 8,
        };
        const messages = [
            make_channel_message({id: 1, is_mentioned: true}),
            make_direct_message({id: 2, is_starred: true}),
            make_channel_message({id: 3, sender_id: 11, reactions: [reaction]}),
            make_channel_message({id: 4, sender_id: 8, reactions: [reaction]}),
            make_channel_message({id: 5, sender_id: 11}),
        ];
        const ids = (narrow: Narrow): number[] =>
            messages
                .filter((message) => message_matches_narrow(message, narrow, state))
                .map((message) => message.id);
        expect(ids({kind: "mentions"})).toEqual([1]);
        expect(ids({kind: "starred"})).toEqual([2]);
        expect(ids({kind: "my_reactions"})).toEqual([3]);
        // A moved message the client never fetched cannot be missing
        // from these views.
        const place = {type: "stream" as const, stream_id: 9, topic: "lunch"};
        expect(place_matches_narrow(place, {kind: "starred"}, state)).toBe(false);
        expect(place_matches_narrow(place, {kind: "mentions"}, state)).toBe(false);
        expect(place_matches_narrow(place, {kind: "my_reactions"}, state)).toBe(false);
    });
});

describe("filter narrows", () => {
    const filter_state = make_app_state({
        current_user_id: 11,
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
        },
        archived_channels: {
            10: make_channel({stream_id: 10, name: "Verona", invite_only: true, is_archived: true}),
        },
        // The user's own messages to it still arrive.
        unsubscribed_channels: {
            11: make_channel_info({stream_id: 11, name: "Web", is_web_public: true}),
        },
        user_topics: make_user_topics({9: {dinner: "muted", lunch: "followed"}}),
    });
    const lunch = make_channel_message({
        id: 1,
        stream_id: 9,
        topic: "lunch",
        is_starred: true,
        content: '<p><a href="https://zulip.com">link</a></p>',
    });
    const resolved = make_channel_message({
        id: 2,
        stream_id: 10,
        topic: "✔ done",
        sender_id: 12,
        is_read: false,
        reactions: [
            {emoji_name: "smile", emoji_code: "1f642", reaction_type: "unicode_emoji", user_id: 8},
        ],
    });
    const dinner = make_channel_message({
        id: 3,
        stream_id: 11,
        topic: "dinner",
        is_mentioned: true,
        content:
            '<div class="message_inline_image"><a href="/user_uploads/1/a.png"><img src="/user_uploads/1/a.png"></a></div>',
    });
    const muted = make_channel_message({
        id: 4,
        stream_id: 9,
        topic: "dinner",
        has_alert_word: true,
    });
    const dm = make_direct_message({id: 5, recipient_ids: [8, 11]});
    const group_dm = make_direct_message({id: 6, recipient_ids: [8, 11, 12]});
    const messages = [lunch, resolved, dinner, muted, dm, group_dm];

    function matching(...terms: NarrowCanonicalTerm[]): number[] {
        return messages
            .filter((message) =>
                message_matches_narrow(message, {kind: "filter", terms}, filter_state),
            )
            .map((message) => message.id);
    }

    const t = (
        operator: "is" | "has" | "in" | "channels" | "topic" | "search",
        operand: string,
        negated = false,
    ): NarrowCanonicalTerm => ({operator, operand, negated});

    it("matches is: operators", () => {
        expect(matching(t("is", "starred"))).toEqual([1]);
        expect(matching(t("is", "unread"))).toEqual([2]);
        expect(matching(t("is", "mentioned"))).toEqual([3]);
        expect(matching(t("is", "dm"))).toEqual([5, 6]);
        expect(matching(t("is", "dm", true))).toEqual([1, 2, 3, 4]);
        expect(matching(t("is", "resolved"))).toEqual([2]);
        expect(matching(t("is", "followed"))).toEqual([1]);
        expect(matching(t("is", "muted"))).toEqual([4]);
        expect(matching(t("is", "alerted"))).toEqual([4]);
        // What a newer server's link may ask for.
        expect(matching(t("is", "unknown"))).toEqual([]);
        expect(matching(t("has", "unknown"))).toEqual([]);
    });

    it("matches has: operators from the rendered content", () => {
        expect(matching(t("has", "link"))).toEqual([1, 3]);
        expect(matching(t("has", "image"))).toEqual([3]);
        expect(matching(t("has", "attachment"))).toEqual([3]);
        expect(matching(t("has", "reaction"))).toEqual([2]);
        expect(
            message_matches_narrow(
                {...lunch, is_local_echo: true},
                {kind: "filter", terms: [t("has", "link")]},
                filter_state,
            ),
        ).toBe(false);
    });

    it("matches channel, topic, people and id operators", () => {
        expect(matching({operator: "channel", operand: 9, negated: true})).toEqual([2, 3, 5, 6]);
        expect(matching(t("topic", "LUNCH"))).toEqual([1]);
        expect(matching({operator: "sender", operand: 12, negated: false})).toEqual([2]);
        expect(matching({operator: "dm-including", operand: [12], negated: false})).toEqual([6]);
        expect(matching({operator: "dm", operand: [8], negated: false})).toEqual([5]);
        expect(matching({operator: "id", operand: 3, negated: false})).toEqual([3]);
        expect(matching({operator: "near", operand: 3, negated: false})).toHaveLength(6);
        expect(matching({operator: "date", operand: "2024-01-01", negated: false})).toHaveLength(6);
    });

    it("matches in: and channels: operators", () => {
        expect(matching(t("in", "home"))).toEqual([1, 2, 3, 5, 6]);
        expect(matching(t("in", "all"))).toHaveLength(6);
        expect(matching(t("channels", "public"))).toEqual([1, 3, 4]);
        expect(matching(t("channels", "web-public"))).toEqual([3]);
        expect(matching(t("channels", "archived"))).toEqual([2]);
        expect(matching(t("channels", "archived", true))).toEqual([1, 3, 4, 5, 6]);
    });

    it("leaves what only the server knows to the server", () => {
        for (const term of [
            t("search", "lunch"),
            {operator: "mentions", operand: 8, negated: false} as const,
        ]) {
            const narrow: Narrow = {kind: "filter", terms: [term]};
            expect(can_apply_locally(narrow)).toBe(false);
            expect(message_matches_narrow(lunch, narrow, filter_state)).toBe(false);
            expect(place_matches_narrow(lunch, narrow, filter_state)).toBe(false);
        }
        expect(can_apply_locally({kind: "channel", channel_id: 9})).toBe(true);
    });

    it("tells whether a place may hold matching messages", () => {
        const place = {type: "stream", stream_id: 9, topic: "lunch"} as const;
        const narrow = (...terms: NarrowCanonicalTerm[]): Narrow => ({kind: "filter", terms});
        expect(place_matches_narrow(place, narrow(t("is", "starred")), filter_state)).toBe(true);
        expect(place_matches_narrow(place, narrow(t("is", "starred", true)), filter_state)).toBe(
            true,
        );
        expect(place_matches_narrow(place, narrow(t("is", "dm")), filter_state)).toBe(false);
        expect(place_matches_narrow(place, narrow(t("topic", "dinner")), filter_state)).toBe(false);
        expect(place_matches_narrow(place, {kind: "combined_feed"}, filter_state)).toBe(true);
        expect(
            place_matches_narrow(
                {...place, topic: "dinner"},
                {kind: "combined_feed"},
                filter_state,
            ),
        ).toBe(false);
        expect(place_matches_narrow(place, {kind: "channel", channel_id: 9}, filter_state)).toBe(
            true,
        );
    });
});

// More of the cases of zulip/zulip's web/tests/filter.test.cjs
// (Apache-2.0).
describe("Zulip's cases of messages in a view", () => {
    it.each([
        {
            name: "an uploaded audio file",
            content:
                '<p><audio controls preload="metadata" src="/user_uploads/randompath/test.mp3" title="zulip.mp3"></audio></p>',
            has: ["attachment"],
        },
        {
            name: "an image in the text",
            content:
                '<p><img alt="Screenshot" class="inline-image" data-original-content-type="image/png" data-original-dimensions="1488x1130" data-original-src="/user_uploads/randompath/test.png" src="/user_uploads/thumbnail/randompath/test.png/840x560.webp"></p>',
            has: ["image", "attachment"],
        },
        {
            name: "an image under the text",
            content:
                '<p><a href="/user_uploads/randompath/test.jpeg">test.jpeg</a></p><div class="message_inline_image"><a href="/user_uploads/randompath/test.jpeg" title="test.jpeg"><img src="/user_uploads/randompath/test.jpeg"></a></div>',
            has: ["link", "image", "attachment"],
        },
        {
            name: "a link",
            content: '<p><a href="http://chat.zulip.org">chat.zulip.org</a></p>',
            has: ["link"],
        },
        {
            name: "another uploaded file",
            content: '<p><a href="/user_uploads/randompath/attachment.ext">attachment.ext</a></p>',
            has: ["link", "attachment"],
        },
        {name: "text", content: "<p>Testing</p>", has: []},
    ])("knows what a message with $name has", ({content, has}) => {
        const message = make_channel_message({id: 1, content});
        const found = ["link", "image", "attachment", "reaction"].filter((operand) =>
            message_matches_narrow(
                message,
                {kind: "filter", terms: [{operator: "has", operand, negated: false}]},
                state,
            ),
        );
        expect(found).toEqual(has);
    });

    it("needs every term to match", () => {
        const matches = (message: Message, ...terms: NarrowCanonicalTerm[]): boolean =>
            message_matches_narrow(message, {kind: "filter", terms}, state);
        const starred_in_bar: NarrowCanonicalTerm[] = [
            {operator: "channel", operand: 9, negated: false},
            {operator: "topic", operand: "Bar", negated: false},
            {operator: "is", operand: "starred", negated: false},
        ];
        const bar = make_channel_message({id: 5, stream_id: 9, topic: "bar", is_starred: true});
        expect(matches(bar, ...starred_in_bar)).toBe(true);
        expect(matches({...bar, is_starred: false}, ...starred_in_bar)).toBe(false);
        expect(
            matches(
                make_channel_message({id: 5, stream_id: 9, topic: "foo", is_starred: true}),
                ...starred_in_bar,
            ),
        ).toBe(false);
        expect(
            matches(
                make_direct_message({id: 5, recipient_ids: [8, 11], is_starred: true}),
                ...starred_in_bar,
            ),
        ).toBe(false);
        const id_in_bar: NarrowCanonicalTerm[] = [
            {operator: "id", operand: 5, negated: false},
            {operator: "topic", operand: "bar", negated: false},
        ];
        expect(matches(bar, ...id_in_bar)).toBe(true);
        expect(matches({...bar, id: 6}, ...id_in_bar)).toBe(false);
    });

    it("counts only topics of channels as resolved", () => {
        const resolved: Narrow = {
            kind: "filter",
            terms: [{operator: "is", operand: "resolved", negated: false}],
        };
        const in_topic = (topic: string): boolean =>
            message_matches_narrow(
                make_channel_message({id: 1, stream_id: 9, topic}),
                resolved,
                state,
            );
        expect(in_topic("✔ foo")).toBe(true);
        expect(in_topic("foo")).toBe(false);
        expect(
            message_matches_narrow(
                make_direct_message({id: 2, recipient_ids: [8, 11]}),
                resolved,
                state,
            ),
        ).toBe(false);
    });
});

describe("contains_no_partial_conversations", () => {
    it("knows the views that show whole conversations", () => {
        expect(contains_no_partial_conversations({kind: "combined_feed"})).toBe(true);
        expect(contains_no_partial_conversations({kind: "dm", user_ids: [7]})).toBe(true);
        expect(contains_no_partial_conversations({kind: "starred"})).toBe(false);
        expect(
            contains_no_partial_conversations({
                kind: "filter",
                terms: [
                    {operator: "is", operand: "resolved", negated: true},
                    {operator: "channel", operand: 9, negated: false},
                ],
            }),
        ).toBe(true);
        for (const term of [
            {operator: "is", operand: "unread", negated: false},
            {operator: "search", operand: "lunch", negated: false},
            {operator: "in", operand: "home", negated: true},
        ] as const) {
            expect(contains_no_partial_conversations({kind: "filter", terms: [term]})).toBe(false);
        }
    });
});
