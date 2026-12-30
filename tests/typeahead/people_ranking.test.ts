import {describe, expect, it} from "vitest";

import type {User} from "../../src/state/types.ts";
import {get_display_group_name} from "../../src/state/user_groups.ts";
import type {
    BroadcastItem,
    GroupItem,
    PersonItem,
    RankingContext,
    Recency,
    UserItem,
} from "../../src/typeahead/people_ranking.ts";
import {
    build_recency,
    compare_people_for_relevance,
    compare_users_for_dms,
    get_recent_topic_names,
    group_matching_names,
    sort_recipients,
} from "../../src/typeahead/people_ranking.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";

function empty_recency(): Recency {
    return {
        latest_dm_message_id: new Map(),
        channel_senders: new Map(),
        topic_senders: new Map(),
        channel_topics: new Map(),
        topic_message_ids: new Map(),
        message_user_ids: new Set(),
    };
}

function user_item(user: User): UserItem {
    return {type: "user", user};
}

function names(items: (PersonItem | GroupItem)[]): string[] {
    return items.map((item) => {
        switch (item.type) {
            case "user":
                return item.user.full_name;
            case "broadcast":
                return `@${item.name}`;
            case "user_group":
                return `*${item.group.name}`;
        }
        return "";
    });
}

const alice = make_user({user_id: 1, full_name: "Alice Smith", email: "alice@zulip.com"});
const alfred = make_user({user_id: 2, full_name: "alfred", email: "fred@zulip.com"});
const bob = make_user({user_id: 3, full_name: "Bob Jones", email: "albob@zulip.com"});
const zed = make_user({user_id: 4, full_name: "Zed", email: "zed@zulip.com"});
const al_bot = make_user({
    user_id: 5,
    full_name: "Al bot",
    email: "al-bot@zulip.com",
    is_bot: true,
});
const gael = make_user({user_id: 6, full_name: "Gaël", email: "gael@zulip.com"});
const gael_plain = make_user({user_id: 7, full_name: "Gaelle", email: "gaelle@zulip.com"});

describe("build_recency", () => {
    it("collects direct message partners and channel senders", () => {
        const recency = build_recency(
            make_app_state({
                recent_dm_conversations: {"1": 40, "1,3": 50, "11": 60},
                messages: {
                    70: make_direct_message({id: 70, recipient_ids: [3, 11]}),
                    20: make_direct_message({id: 20, recipient_ids: [3, 11]}),
                    80: make_channel_message({id: 80, sender_id: 1, topic: "Lunch"}),
                    81: make_channel_message({id: 81, sender_id: 1, topic: "lunch"}),
                    90: make_channel_message({id: 90, sender_id: 2, is_local_echo: true}),
                },
            }),
        );
        expect([...recency.latest_dm_message_id]).toEqual([
            [1, 50],
            [11, 60],
            [3, 70],
        ]);
        expect([...recency.channel_senders.get(9)!]).toEqual([[1, 81]]);
        expect([...recency.topic_senders.get("9:lunch")!]).toEqual([[1, 81]]);
        // Local echoes count among the people of the loaded messages.
        expect([...recency.message_user_ids].toSorted((a, b) => a - b)).toEqual([1, 2, 3, 8, 11]);
    });
});

describe("get_recent_topic_names", () => {
    it("has the listed topics and those of the loaded messages", () => {
        const state = make_app_state({
            topics: {9: [{topic: "Listed", max_message_id: 9}], 10: []},
            messages: {
                1: make_channel_message({id: 1, stream_id: 9, topic: "lunch"}),
                8: make_channel_message({id: 8, stream_id: 9, topic: "listed"}),
                2: make_channel_message({id: 2, stream_id: 10, topic: "older"}),
                3: make_channel_message({id: 3, stream_id: 10, topic: "newer"}),
                4: make_channel_message({id: 4, stream_id: 10, topic: "Newer"}),
            },
        });
        const get_recency = (): Recency => build_recency(state);
        expect(get_recent_topic_names(state, get_recency, 9)).toEqual(["Listed", "lunch"]);
        expect(get_recent_topic_names(state, get_recency, 10)).toEqual(["Newer", "older"]);
        expect(get_recent_topic_names(state, get_recency, 11)).toEqual([]);
    });
});

describe("compare_users_for_dms", () => {
    it("prefers recent conversations, then short names when typing, then names", () => {
        const recency = empty_recency();
        recency.latest_dm_message_id.set(alice.user_id, 10);
        recency.latest_dm_message_id.set(bob.user_id, 20);
        recency.latest_dm_message_id.set(gael.user_id, 20);
        expect(compare_users_for_dms(bob, alice, recency)).toBe(-1);
        expect(compare_users_for_dms(alice, bob, recency)).toBe(1);
        expect(compare_users_for_dms(alice, zed, recency)).toBe(-1);
        expect(compare_users_for_dms(zed, alice, recency)).toBe(1);
        expect(compare_users_for_dms(bob, gael, recency)).toBeLessThan(0);
        expect(compare_users_for_dms(zed, alfred, recency, "x")).toBe(-1);
        expect(compare_users_for_dms(alfred, zed, recency, "x")).toBe(1);
        expect(compare_users_for_dms(zed, alfred, recency)).toBeGreaterThan(0);
        expect(compare_users_for_dms(zed, {...zed}, recency, "x")).toBe(0);
    });
});

describe("compare_people_for_relevance", () => {
    const recency = empty_recency();
    recency.topic_senders.set("9:lunch", new Map([[zed.user_id, 30]]));
    recency.channel_senders.set(
        9,
        new Map([
            [zed.user_id, 30],
            [bob.user_id, 25],
            [alice.user_id, 25],
        ]),
    );
    recency.latest_dm_message_id.set(alfred.user_id, 5);
    const in_topic = {recency, stream_id: 9, topic: "Lunch"};
    const all: BroadcastItem = {type: "broadcast", name: "all", idx: 0};
    const topic: BroadcastItem = {type: "broadcast", name: "topic", idx: 4};

    it("ranks topic senders, then channel senders, then by direct messages", () => {
        const people = [alfred, alice, bob, zed, gael].map((user) => user_item(user));
        expect(
            names(people.toSorted((a, b) => compare_people_for_relevance(a, b, in_topic))),
        ).toEqual(["Zed", "Alice Smith", "Bob Jones", "alfred", "Gaël"]);
    });

    it("ranks people with a connection above wildcards", () => {
        const sorted = (context: RankingContext): string[] =>
            names(
                [topic, user_item(gael), user_item(bob), user_item(alfred), all].toSorted((a, b) =>
                    compare_people_for_relevance(a, b, context),
                ),
            );
        expect(sorted({recency, stream_id: 9})).toEqual([
            "Bob Jones",
            "alfred",
            "@all",
            "@topic",
            "Gaël",
        ]);
        expect(sorted(in_topic)).toEqual(["Bob Jones", "alfred", "@all", "@topic", "Gaël"]);
        expect(sorted({recency})).toEqual(["alfred", "@all", "@topic", "Bob Jones", "Gaël"]);
        // A subscriber ranks above the wildcards too.
        expect(sorted({recency, stream_id: 9, subscribed: {[gael.user_id]: true}})).toEqual([
            "Gaël",
            "Bob Jones",
            "alfred",
            "@all",
            "@topic",
        ]);
    });

    it("ranks the channel's subscribers first", () => {
        const people = [alfred, alice, bob, zed, gael].map((user) => user_item(user));
        const context = {...in_topic, subscribed: {[gael.user_id]: true, [bob.user_id]: true}};
        expect(
            names(people.toSorted((a, b) => compare_people_for_relevance(a, b, context))),
        ).toEqual(["Bob Jones", "Gaël", "Zed", "Alice Smith", "alfred"]);
    });
});

describe("group names", () => {
    it("names system groups as the web app does", () => {
        expect(get_display_group_name("role:internet")).toBe("Everyone on the internet");
        expect(get_display_group_name("role:everyone")).toBe("Everyone including guests");
        expect(get_display_group_name("role:fullmembers")).toBe("Full members");
        expect(get_display_group_name("role:moderators")).toBe("Moderators");
        expect(get_display_group_name("role:administrators")).toBe("Administrators");
        expect(get_display_group_name("role:owners")).toBe("Owners");
        expect(get_display_group_name("role:nobody")).toBe("Nobody");
        expect(get_display_group_name("support")).toBe("support");
        expect(group_matching_names(make_user_group({id: 1, name: "role:members"}))).toEqual([
            "Everyone except guests",
            "Members",
        ]);
    });
});

describe("sort_recipients", () => {
    const state = make_app_state({
        user_groups: {
            20: make_user_group({id: 20, name: "albatross", members: [1]}),
            21: make_user_group({id: 21, name: "zebras", members: [3]}),
            22: make_user_group({id: 22, name: "almost empty", direct_subgroup_ids: [23]}),
            23: make_user_group({id: 23, name: "empty"}),
        },
    });
    const groups: GroupItem[] = Object.values(state.user_groups).map((group) => ({
        type: "user_group",
        group,
    }));
    const users = [zed, bob, al_bot, alfred, alice].map((user) => user_item(user));
    const context = {recency: empty_recency()};

    it("orders by match quality, groups after the best users", () => {
        expect(names(sort_recipients({users, query: "al", context, groups, state}))).toEqual([
            "alfred",
            "Alice Smith",
            "*albatross",
            "Al bot",
            "Bob Jones",
            "Zed",
            "*zebras",
        ]);
    });

    it("matches emails after names", () => {
        const helper = make_user({
            user_id: 9,
            full_name: "Helper",
            email: "help-fred@zulip.com",
            is_bot: true,
        });
        expect(
            names(
                sort_recipients({
                    users: [...users, user_item(helper)],
                    query: "fred",
                    context,
                    state,
                }),
            ),
        ).toEqual(["alfred", "Helper", "Zed", "Bob Jones", "Alice Smith", "Al bot"]);
    });

    it("keeps one channel-wide wildcard", () => {
        const items: PersonItem[] = [
            {type: "broadcast", name: "all", idx: 0},
            {type: "broadcast", name: "everyone", idx: 1},
            {type: "broadcast", name: "topic", idx: 4},
        ];
        expect(names(sort_recipients({users: items, query: "", context, state}))).toEqual([
            "@all",
            "@topic",
        ]);
    });

    it("ranks diacritic matches above stripped ones", () => {
        expect(
            names(
                sort_recipients({
                    users: [gael_plain, gael].map((user) => user_item(user)),
                    query: "gaë",
                    context,
                    state,
                }),
            ),
        ).toEqual(["Gaël", "Gaelle"]);
    });

    it("stops at the maximum number of items", () => {
        expect(
            names(sort_recipients({users, query: "", context, groups, state, max_num_items: 2})),
        ).toEqual(["alfred", "Alice Smith"]);
    });
});

// Cases of web/tests/typeahead_helper.test.cjs in zulip/zulip, with
// its people.
describe("sort_recipients, as in Zulip's tests", () => {
    const [a_bot, a_user, b_user_1, b_user_2, b_user_3, b_bot, zman] = [
        make_user({
            user_id: 1,
            full_name: "A Zulip test bot",
            email: "a_bot@zulip.com",
            is_bot: true,
        }),
        make_user({user_id: 2, full_name: "A Zulip user", email: "a_user@zulip.org"}),
        make_user({user_id: 3, full_name: "Bob 1", email: "b_user_1@zulip.net"}),
        make_user({user_id: 4, full_name: "Bob 2", email: "b_user_2@zulip.net"}),
        make_user({user_id: 5, full_name: "Bob 3", email: "b_user_3@zulip.net"}),
        make_user({user_id: 6, full_name: "B bot", email: "b_bot@example.com", is_bot: true}),
        make_user({user_id: 7, full_name: "Zman", email: "zman@test.net"}),
    ];
    const everyone = [a_bot, a_user, b_user_1, b_user_2, b_user_3, b_bot, zman];
    const state = make_app_state();
    const wildcards = ["all", "everyone", "stream", "channel", "topic"].map(
        (name, idx): BroadcastItem => ({type: "broadcast", name, idx}),
    );

    function sorted(
        query: string,
        context: Partial<RankingContext> = {},
        users: PersonItem[] = everyone.map((user) => user_item(user)),
    ): string[] {
        return names(
            sort_recipients({users, query, context: {recency: empty_recency(), ...context}, state}),
        );
    }

    // Who sent the latest message to a channel and a topic of it.
    function recency_of_senders(stream_id: number, topic: string, senders: User[]): Recency {
        const message_ids = new Map(senders.map((user, index) => [user.user_id, index + 1]));
        return {
            ...empty_recency(),
            channel_senders: new Map([[stream_id, message_ids]]),
            topic_senders: new Map([[`${stream_id}:${topic}`, message_ids]]),
        };
    }

    function subscribers(...users: User[]): Record<number, true> {
        return Object.fromEntries(users.map((user) => [user.user_id, true]));
    }

    it("puts people before bots, and matches by name before those by email", () => {
        expect(sorted("b")).toEqual([
            "Bob 1",
            "Bob 2",
            "Bob 3",
            "B bot",
            "A Zulip test bot",
            // These do not match, and the shorter name comes first.
            "Zman",
            "A Zulip user",
        ]);
        expect(sorted("b_user_1@zulip.net")).toEqual([
            "Bob 1",
            "Zman",
            "Bob 2",
            "Bob 3",
            "A Zulip user",
            "B bot",
            "A Zulip test bot",
        ]);
        expect(sorted("a")).toEqual([
            "A Zulip user",
            "A Zulip test bot",
            "Zman",
            "Bob 1",
            "Bob 2",
            "Bob 3",
            "B bot",
        ]);
    });

    it("puts the channel's subscribers and latest senders first", () => {
        expect(
            sorted("b", {
                stream_id: 1,
                topic: "Dev topic",
                subscribed: subscribers(b_user_2, b_user_3, b_bot),
                recency: recency_of_senders(1, "dev topic", [zman, b_user_3, b_bot]),
            }),
        ).toEqual(["Bob 3", "Bob 2", "Bob 1", "B bot", "A Zulip test bot", "Zman", "A Zulip user"]);
        expect(
            sorted("h", {
                stream_id: 2,
                topic: "Linux topic",
                recency: recency_of_senders(2, "linux topic", [b_user_3, zman]),
            }),
        ).toEqual(["Zman", "Bob 3", "A Zulip user", "Bob 1", "Bob 2", "A Zulip test bot", "B bot"]);
    });

    it("puts recent direct messages after the channel's own people", () => {
        const recency = {
            ...empty_recency(),
            latest_dm_message_id: new Map([
                [b_user_2.user_id, 200],
                [b_user_1.user_id, 100],
            ]),
        };
        expect(sorted("b", {recency}).slice(0, 3)).toEqual(["Bob 2", "Bob 1", "Bob 3"]);
        const in_channel = {stream_id: 2, topic: "Linux topic", recency};
        expect(sorted("b", {...in_channel, subscribed: subscribers(b_user_3)}).slice(0, 3)).toEqual(
            ["Bob 3", "Bob 2", "Bob 1"],
        );
        const sent_by_bob_3 = recency_of_senders(2, "linux topic", [b_user_3]);
        expect(
            sorted("b", {
                ...in_channel,
                subscribed: subscribers(b_user_1, b_user_2, b_user_3),
                recency: {...sent_by_bob_3, latest_dm_message_id: recency.latest_dm_message_id},
            }).slice(0, 3),
        ).toEqual(["Bob 3", "Bob 2", "Bob 1"]);
    });

    it("puts a matching wildcard first, once, and the wildcards in their order", () => {
        const all = wildcards[0]!;
        const in_channel = {stream_id: 2, topic: "Linux topic"};
        expect(sorted("a", in_channel, [all, user_item(a_user), all])).toEqual([
            "@all",
            "A Zulip user",
        ]);
        expect(sorted("a", {}, [all, user_item(a_user), all])).toEqual(["@all", "A Zulip user"]);
        const context = {recency: empty_recency(), ...in_channel};
        expect(
            names(
                [user_item(zman), ...wildcards.toReversed(), user_item(a_user)].toSorted((a, b) =>
                    compare_people_for_relevance(a, b, context),
                ),
            ),
        ).toEqual(["@all", "@everyone", "@stream", "@channel", "@topic", "A Zulip user", "Zman"]);
    });
});
