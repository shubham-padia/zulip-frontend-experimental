import {describe, expect, it} from "vitest";

import type {GroupItem, PersonItem, Recency} from "../../src/typeahead/people_ranking.ts";
import {MAX_ITEMS} from "../../src/typeahead/people_ranking.ts";
import type {PersonSuggestionOptions} from "../../src/typeahead/person_suggestions.ts";
import {
    broadcast_description,
    broadcast_mentions,
    get_person_suggestions,
    get_user_groups_allowed_to_mention,
    get_user_groups_for_dm,
    make_dm_permission_check,
    query_matches_group_name,
    query_matches_person,
} from "../../src/typeahead/person_suggestions.ts";
import {
    make_app_state,
    make_channel_message,
    make_direct_message,
    make_user,
    make_user_group,
} from "../fixtures/app_state.ts";

function empty_recency(): Recency {
    return {latest_dm_message_id: new Map(), channel_senders: new Map(), topic_senders: new Map()};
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
    it("offers every wildcard in a channel, and two in a direct message", () => {
        expect(broadcast_mentions(false).map((item) => item.name)).toEqual([
            "all",
            "everyone",
            "stream",
            "channel",
            "topic",
        ]);
        const dm_items = broadcast_mentions(true);
        expect(dm_items.map((item) => item.name)).toEqual(["all", "everyone"]);
        expect(broadcast_description(dm_items[0]!, true)).toBe("Notify recipients");
        const channel_items = broadcast_mentions(false);
        const all = channel_items[0];
        const topic = channel_items[4];
        expect(broadcast_description(all!, false)).toBe("Notify all channel subscribers");
        expect(broadcast_description(topic!, false)).toBe(
            "Notify participants in this conversation",
        );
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

    it("offers small groups as direct message recipients", () => {
        expect(get_user_groups_for_dm(state).map((group) => group.name)).toEqual([
            "role:members",
            "support",
            "secret",
            "design",
        ]);
    });
});

describe("make_dm_permission_check", () => {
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
        expect(make_dm_permission_check([], make_state([11], [11]))).toBeUndefined();
    });

    it("allows anyone when the user may start and a recipient may send", () => {
        expect(make_dm_permission_check([1], make_state([11], [1]))).toBeUndefined();
    });

    it("limits candidates otherwise", () => {
        const check = make_dm_permission_check([], make_state([11], [1]))!;
        expect(check(1)).toBe(true);
        expect(check(2)).toBe(false);
        expect(check(3)).toBe(true);

        const with_bot = make_dm_permission_check([3], make_state([], [1]))!;
        expect(with_bot(4)).toBe(true);
        expect(with_bot(2)).toBe(false);
        expect(with_bot(1)).toBe(true);

        const permitted_sender = make_dm_permission_check([2], make_state([], [11]))!;
        expect(permitted_sender(2)).toBe(true);

        const permitted_recipient = make_dm_permission_check([1, 11], make_state([], [1]))!;
        expect(permitted_recipient(2)).toBe(true);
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
        muted_user_ids: {14: true},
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
        const suggestions = get_person_suggestions("sender", big_state, mention_options);
        expect(suggestions).toHaveLength(MAX_ITEMS);
        expect(names(suggestions)).not.toContain("Sender quiet");
    });
});
