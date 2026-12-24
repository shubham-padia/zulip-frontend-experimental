import {describe, expect, it} from "vitest";

import type {GroupItem, PersonItem, Recency} from "../../src/typeahead/people_ranking.ts";
import {MAX_ITEMS, build_recency} from "../../src/typeahead/people_ranking.ts";
import type {PersonSuggestionOptions} from "../../src/typeahead/person_suggestions.ts";
import {
    broadcast_description,
    broadcast_mentions,
    get_person_suggestions,
    get_subscriber_count,
    get_user_groups_allowed_to_mention,
    get_user_groups_for_dm,
    make_check_message_permission_for_dm_candidate,
    person_secondary_text,
    query_matches_group_name,
    query_matches_person,
} from "../../src/typeahead/person_suggestions.ts";
import {make_app_state, make_empty_narrow} from "../fixtures/app_state.ts";
import {make_custom_profile_field} from "../fixtures/custom_profile_field.ts";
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

const mention_options: PersonSuggestionOptions = {
    want_broadcast: true,
    is_dm: false,
    groups: "mention",
    stream_id: 9,
    topic: "lunch",
    recency: empty_recency(),
};

describe("broadcast mentions", () => {
    const wildcard_names = (state: ReturnType<typeof make_app_state>, is_dm = false): string[] =>
        broadcast_mentions(state, {is_dm, stream_id: 9, topic: "lunch"}, build_recency(state)).map(
            (item) => item.name,
        );
    // A realm where the user may not mention many users.
    const limited = (
        fields: Parameters<typeof make_app_state>[0] = {},
    ): ReturnType<typeof make_app_state> => {
        const state = make_app_state(fields);
        state.realm.realm_can_mention_many_users_group = {direct_members: [], direct_subgroups: []};
        return state;
    };
    const many_subscribers = Object.fromEntries(
        Array.from({length: 16}, (_, index) => [100 + index, true]),
    );

    it("offers every wildcard in a channel, and two in a direct message", () => {
        const state = make_app_state();
        expect(wildcard_names(state)).toEqual(["all", "everyone", "stream", "channel", "topic"]);
        const dm_items = broadcast_mentions(
            state,
            {is_dm: true, stream_id: undefined, topic: undefined},
            empty_recency(),
        );
        expect(dm_items.map((item) => item.name)).toEqual(["all", "everyone"]);
        expect(broadcast_description(dm_items[0]!, true)).toBe("Notify recipients");
        const channel_items = broadcast_mentions(
            state,
            {is_dm: false, stream_id: 9, topic: "lunch"},
            empty_recency(),
        );
        expect(broadcast_description(channel_items[0]!, false)).toBe(
            "Notify all channel subscribers",
        );
        expect(broadcast_description(channel_items[4]!, false)).toBe(
            "Notify participants in this conversation",
        );
    });

    it("offers only @topic in a large channel, unless the user may mention many", () => {
        const large = limited();
        large.channels[9]!.subscriber_count = 16;
        expect(wildcard_names(large)).toEqual(["topic"]);
        large.realm.realm_can_mention_many_users_group = {
            direct_members: [11],
            direct_subgroups: [],
        };
        expect(wildcard_names(large)).toHaveLength(5);
        // A direct message keeps its wildcards.
        expect(wildcard_names(limited(), true)).toEqual(["all", "everyone"]);
    });

    it("counts the loaded subscribers when the server sent no count", () => {
        const state = limited({
            channel_subscribers: {9: {status: "loaded", subscribed: many_subscribers}},
        });
        state.channels[9]!.subscriber_count = undefined;
        expect(wildcard_names(state)).toEqual(["topic"]);
        expect(get_subscriber_count(state, 9)).toBe(16);
        expect(get_subscriber_count(state, 404)).toBe(0);
    });

    it("offers none in a large topic of a large channel", () => {
        const messages = Object.fromEntries(
            Array.from({length: 16}, (_, index) => [
                index + 1,
                make_channel_message({
                    id: index + 1,
                    sender_id: 100 + index,
                    topic: index === 0 ? "Lunch" : "lunch",
                }),
            ]),
        );
        const state = limited({messages});
        state.channels[9]!.subscriber_count = 16;
        expect(wildcard_names(state)).toEqual([]);
        // Deleted messages do not count.
        const recency = build_recency(state);
        delete state.messages[1];
        const topic = {is_dm: false, stream_id: 9, topic: "lunch"};
        expect(broadcast_mentions(state, topic, recency).map((item) => item.name)).toEqual([
            "topic",
        ]);
    });

    it("counts who reacted in a topic as its participants", () => {
        const reactions = Array.from({length: 15}, (_, index) => ({
            emoji_name: "smile",
            emoji_code: "1f642",
            reaction_type: "unicode_emoji" as const,
            user_id: 100 + index,
        }));
        const state = limited({
            messages: {1: make_channel_message({id: 1, sender_id: 8, topic: "lunch", reactions})},
        });
        state.channels[9]!.subscriber_count = 16;
        expect(wildcard_names(state)).toEqual([]);
        state.messages[1]!.reactions.pop();
        expect(wildcard_names(state)).toEqual(["topic"]);
    });
});

describe("matchers", () => {
    it("matches people by name, ignoring diacritics", () => {
        const user = make_user({user_id: 1, full_name: "Gaël Martin"});
        expect(query_matches_person("gael", {type: "user", user})).toBe(true);
        expect(query_matches_person("mar", {type: "user", user})).toBe(true);
        expect(query_matches_person("ar", {type: "user", user}, true)).toBe(false);
        expect(query_matches_person("ev", {type: "broadcast", name: "everyone", idx: 1})).toBe(
            true,
        );
    });

    it("matches people by the email the user can see", () => {
        const hidden = make_user({user_id: 1, full_name: "Iago", email: "user1@example.com"});
        expect(query_matches_person("user1", {type: "user", user: hidden})).toBe(false);
        const visible = {...hidden, delivery_email: "iago@zulip.com"};
        expect(query_matches_person("iago@z", {type: "user", user: visible})).toBe(true);
        expect(query_matches_person("zulip", {type: "user", user: visible})).toBe(true);
        expect(query_matches_person("example", {type: "user", user: visible})).toBe(false);
    });

    it("matches people by profile fields that the organization uses for it", () => {
        const user = make_user({
            user_id: 1,
            full_name: "Iago",
            profile_data: {
                51: {value: "Alpha", rendered_value: null},
                52: {value: "Beta", rendered_value: null},
            },
        });
        const fields = [
            make_custom_profile_field({id: 50, use_for_user_matching: true}),
            make_custom_profile_field({id: 51, use_for_user_matching: true}),
            make_custom_profile_field({id: 52, type: 7}),
        ];
        const matches = (query: string): boolean =>
            query_matches_person(query, {type: "user", user}, false, fields);
        expect(matches("alpha")).toBe(true);
        expect(matches("älpha")).toBe(true);
        expect(matches("beta")).toBe(false);
        // Only where asked for.
        expect(query_matches_person("alpha", {type: "user", user})).toBe(false);
    });

    it("shows the email or profile field that a query matched", () => {
        const fields = [make_custom_profile_field({id: 51, use_for_user_matching: true})];
        const secondary = (
            query: string | undefined,
            value: string,
            delivery_email: string | null,
        ): string | undefined =>
            person_secondary_text(
                make_user({
                    user_id: 1,
                    full_name: "Iago",
                    delivery_email,
                    profile_data: {51: {value, rendered_value: null}},
                }),
                query,
                fields,
            );
        expect(secondary(undefined, "Alpha", "a_user@zulip.org")).toBe("a_user@zulip.org");
        expect(secondary("iago", "Alpha", "a_user@zulip.org")).toBe("a_user@zulip.org");
        expect(secondary("alpha", "Alpha", "a_user@zulip.org")).toBe("Alpha");
        expect(secondary("a_user", "a_user", "a_user@zulip.org")).toBe("a_user@zulip.org, a_user");
        expect(secondary("a_usèr", "a_user", "a_user@zulip.org")).toBe("a_user@zulip.org, a_user");
        expect(secondary("", "Alpha", null)).toBe("Alpha");
        expect(secondary("iago", "Alpha", null)).toBeUndefined();
    });

    it("matches groups by display name", () => {
        const members = make_user_group({id: 1, name: "role:members", is_system_group: true});
        expect(query_matches_group_name("memb", members)).toBe(true);
        expect(query_matches_group_name("guests", members)).toBe(true);
        expect(query_matches_group_name("admin", members)).toBe(false);
    });
});

describe("groups", () => {
    const state = make_app_state({
        user_groups: {
            1: make_user_group({id: 1, name: "role:members", is_system_group: true}),
            2: make_user_group({id: 2, name: "role:internet", is_system_group: true}),
            3: make_user_group({id: 3, name: "support", can_mention_group: 1}),
            4: make_user_group({id: 4, name: "old", deactivated: true, can_mention_group: 1}),
            5: make_user_group({id: 5, name: "secret", can_mention_group: 6}),
            7: make_user_group({id: 7, name: "design", can_mention_group: 1}),
            6: make_user_group({
                id: 6,
                name: "big",
                members: Array.from({length: 21}, (_, index) => index).map((n) => 100 + n),
            }),
        },
    });
    state.user_groups[1]!.members = [11];

    it("offers groups the user may mention", () => {
        expect(get_user_groups_allowed_to_mention(state).map((group) => group.name)).toEqual([
            "support",
            "design",
        ]);
    });

    it("leaves out groups for direct messages with people a guest does not see", () => {
        state.user_groups[7]!.members = [404];
        expect(get_user_groups_for_dm(state).map((group) => group.name)).not.toContain("design");
        state.user_groups[7]!.members = [];
    });

    it("offers small groups as direct message recipients", () => {
        expect(get_user_groups_for_dm(state).map((group) => group.name)).toEqual([
            "role:members",
            "support",
            "secret",
            "design",
        ]);
    });
});

describe("make_check_message_permission_for_dm_candidate", () => {
    const users = {
        11: make_user({user_id: 11, full_name: "Iago"}),
        1: make_user({user_id: 1, full_name: "Admin"}),
        2: make_user({user_id: 2, full_name: "Member"}),
        3: make_user({user_id: 3, full_name: "Bot", is_bot: true}),
        4: make_user({user_id: 4, full_name: "Bot 2", is_bot: true}),
    };
    const make_state = (
        initiators: number[],
        permitted: number[],
    ): ReturnType<typeof make_app_state> =>
        make_app_state({
            users,
            realm: {
                ...make_app_state().realm,
                realm_direct_message_initiator_group: {
                    direct_members: initiators,
                    direct_subgroups: [],
                },
                realm_direct_message_permission_group: {
                    direct_members: permitted,
                    direct_subgroups: [],
                },
            },
        });

    it("allows anyone when the user may start and send messages", () => {
        expect(
            make_check_message_permission_for_dm_candidate([], make_state([11], [11])),
        ).toBeUndefined();
    });

    it("allows anyone when the user may start and a recipient may send", () => {
        expect(
            make_check_message_permission_for_dm_candidate([1], make_state([11], [1])),
        ).toBeUndefined();
    });

    it("limits candidates otherwise", () => {
        const check = make_check_message_permission_for_dm_candidate([], make_state([11], [1]))!;
        expect(check(1)).toBe(true);
        expect(check(2)).toBe(false);
        expect(check(3)).toBe(true);

        const with_bot = make_check_message_permission_for_dm_candidate([3], make_state([], [1]))!;
        expect(with_bot(4)).toBe(true);
        expect(with_bot(2)).toBe(false);
        expect(with_bot(1)).toBe(true);

        const permitted_sender = make_check_message_permission_for_dm_candidate(
            [2],
            make_state([], [11]),
        )!;
        expect(permitted_sender(2)).toBe(true);

        const permitted_recipient = make_check_message_permission_for_dm_candidate(
            [1, 11],
            make_state([], [1]),
        )!;
        expect(permitted_recipient(2)).toBe(true);
    });

    it("leaves out people for a conversation the user may not start", () => {
        const state = make_state([], [11]);
        state.narrows["dm:1"] = make_empty_narrow();
        const check = make_check_message_permission_for_dm_candidate([], state)!;
        expect(check(1)).toBe(false);
        // The client does not know whether this one is new.
        expect(check(2)).toBe(true);
    });
});

describe("get_person_suggestions", () => {
    const users = {
        11: make_user({user_id: 11, full_name: "Iago"}),
        8: make_user({user_id: 8, full_name: "King Hamlet"}),
        12: make_user({user_id: 12, full_name: "Othello"}),
        13: make_user({user_id: 13, full_name: "Hamlet", is_active: false}),
        14: make_user({user_id: 14, full_name: "Muted Ham"}),
        15: make_user({user_id: 15, full_name: "Hamlet"}),
    };
    const state = make_app_state({
        users,
        muted_users: {14: 1_764_000_000},
        messages: {
            1: make_channel_message({id: 1, sender_id: 12}),
            2: make_direct_message({id: 2, sender_id: 11, recipient_ids: [11, 13]}),
        },
        user_groups: {
            1: make_user_group({id: 1, name: "hamlets", members: [8, 15], can_mention_group: 2}),
            2: make_user_group({
                id: 2,
                name: "role:everyone",
                members: [11],
                is_system_group: true,
            }),
        },
    });

    it("offers people, groups and wildcards", () => {
        expect(names(get_person_suggestions("ham", state, mention_options))).toEqual([
            "Hamlet",
            "King Hamlet",
            "*hamlets",
        ]);
        expect(names(get_person_suggestions("a", state, mention_options)).slice(0, 3)).toEqual([
            "@all",
            "Hamlet",
            "Iago",
        ]);
    });

    it("finds people by profile fields only where asked to", () => {
        const fields_state = make_app_state({
            ...state,
            users: {
                ...users,
                12: {...users[12], profile_data: {1: {value: "moor", rendered_value: null}}},
            },
            custom_profile_fields: [
                make_custom_profile_field({id: 1, use_for_user_matching: true}),
            ],
        });
        expect(names(get_person_suggestions("moo", fields_state, mention_options))).toEqual([]);
        expect(
            names(
                get_person_suggestions("moo", fields_state, {
                    ...mention_options,
                    match_profile_fields: true,
                }),
            ),
        ).toEqual(["Othello"]);
    });

    it("finds a user by name and id", () => {
        expect(names(get_person_suggestions("Hamlet|15", state, mention_options))).toEqual([
            "Hamlet",
        ]);
        expect(names(get_person_suggestions("Hamlet|x", state, mention_options))).toEqual([]);
    });

    it("leaves out excluded users and those the user may not message", () => {
        const dm_state = make_app_state({
            ...state,
            realm: {
                ...state.realm,
                realm_direct_message_initiator_group: {direct_members: [], direct_subgroups: []},
                realm_direct_message_permission_group: {direct_members: [8], direct_subgroups: []},
            },
        });
        expect(
            names(
                get_person_suggestions("", dm_state, {
                    ...mention_options,
                    want_broadcast: false,
                    is_dm: true,
                    groups: "dm",
                    exclude_user_ids: [15],
                    dm_permission_recipient_ids: [],
                }),
            ),
        ).toEqual(["King Hamlet", "*hamlets", "*role:everyone"]);
    });

    it("searches only the people of loaded messages when they are enough", () => {
        const many: Record<number, ReturnType<typeof make_user>> = {};
        const messages: Record<number, ReturnType<typeof make_channel_message>> = {};
        for (let id = 100; id < 100 + MAX_ITEMS; id += 1) {
            many[id] = make_user({user_id: id, full_name: `Sender ${id}`});
            messages[id] = make_channel_message({id, sender_id: id});
        }
        many[99] = make_user({user_id: 99, full_name: "Sender quiet"});
        const big_state = make_app_state({users: many, messages});
        const suggestions = get_person_suggestions("sender", big_state, {
            ...mention_options,
            recency: build_recency(big_state),
        });
        expect(suggestions).toHaveLength(MAX_ITEMS);
        expect(names(suggestions)).not.toContain("Sender quiet");
    });
});
