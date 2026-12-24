import {describe, expect, it} from "vitest";

import {
    build_people_matcher,
    dm_matches_search_string,
    get_by_email,
    get_display_full_name,
    get_mention_syntax,
    get_recipient_names,
    get_user_id_from_name,
    get_visible_email,
    is_conversation_with_self,
    is_duplicate_full_name,
    is_valid_user_id,
    pm_lookup_key_from_user_ids,
    sorted_other_user_ids,
    user_can_direct_message,
    user_ids_string_to_ids_array,
} from "../src/people.ts";

import {make_app_state} from "./fixtures/app_state.ts";
import {make_system_group, make_user_group, system_group_ids} from "./fixtures/example_group.ts";
import {make_user} from "./fixtures/example_user.ts";

const state = make_app_state();
state.users[13] = make_user({user_id: 13, full_name: "aaron"});

it("names the other participants, sorted as Zulip sorts", () => {
    expect(get_recipient_names([12, 11, 8, 13], state)).toEqual([
        "aaron",
        "King Hamlet",
        "Othello, the Moor of Venice",
    ]);
});

it("names the current user in a conversation with themselves", () => {
    expect(get_recipient_names([11], state)).toEqual(["Iago"]);
    expect(is_conversation_with_self([11], state)).toBe(true);
    expect(is_conversation_with_self([8, 11], state)).toBe(false);
    expect(is_conversation_with_self([], state)).toBe(false);
});

it("knows from the system groups that a user exists whose data it lacks", () => {
    const user_groups = {
        1: make_user_group({id: 1, name: "role:members", is_system_group: true, members: [99]}),
        2: make_user_group({id: 2, name: "support", members: [98]}),
    };
    expect(is_valid_user_id(8, {...state, user_groups})).toBe(true);
    expect(is_valid_user_id(99, {...state, user_groups})).toBe(true);
    expect(is_valid_user_id(98, {...state, user_groups})).toBe(false);
});

it("names users the client does not know", () => {
    expect(get_recipient_names([99, 8], state)).toEqual(["King Hamlet", "Unknown user"]);
});

it("names muted users as Zulip does, except where asked for their names", () => {
    const muted: typeof state = {...state, muted_users: {8: 1_764_000_000}};
    expect(get_display_full_name(8, muted)).toBe("Muted user");
    expect(get_display_full_name(12, muted)).toBe("Othello, the Moor of Venice");
    expect(get_display_full_name(99, muted)).toBe("Unknown user");
    expect(get_recipient_names([8, 11, 12], muted)).toEqual([
        "Muted user",
        "Othello, the Moor of Venice",
    ]);
    expect(get_recipient_names([8, 11], muted, {show_muted_names: true})).toEqual(["King Hamlet"]);
});

it("marks guests where the organization asks for it", () => {
    const with_guest = make_app_state();
    with_guest.users[8]!.is_guest = true;
    expect(get_recipient_names([8, 11, 12], with_guest)).toEqual([
        "King Hamlet (guest)",
        "Othello, the Moor of Venice",
    ]);
    with_guest.realm.realm_enable_guest_user_indicator = false;
    expect(get_recipient_names([8, 11], with_guest)).toEqual(["King Hamlet"]);
});

it("matches a conversation when any participant matches", () => {
    const users = [state.users[8]!, state.users[12]!];
    expect(dm_matches_search_string(users, "ham")).toBe(true);
    expect(dm_matches_search_string(users, " moor ")).toBe(true);
    expect(dm_matches_search_string(users, "iago")).toBe(false);
    expect(dm_matches_search_string(users, "")).toBe(true);
    expect(dm_matches_search_string([], "")).toBe(false);
});

describe("build_people_matcher", () => {
    const users = [
        make_user({user_id: 8, full_name: "King Hamlet", email: "user8@zulip.test"}),
        make_user({
            user_id: 12,
            full_name: "Othello, the Moor of Venice",
            email: "user12@zulip.test",
            delivery_email: "othello@zulip.com",
        }),
        make_user({user_id: 30, full_name: "Zoë Ångström", email: "zoe@zulip.com"}),
    ];

    function matches(search_text: string): number[] {
        const matcher = build_people_matcher(search_text);
        return users.filter((user) => matcher(user)).map((user) => user.user_id);
    }

    it("matches the start of any word of the name, for every word typed", () => {
        expect(matches("ham")).toEqual([8]);
        expect(matches("  HAM  ")).toEqual([8]);
        expect(matches("king ham")).toEqual([8]);
        expect(matches("ham king")).toEqual([8]);
        expect(matches("amlet")).toEqual([]);
        expect(matches("the moor")).toEqual([12]);
        expect(matches("")).toEqual([8, 12, 30]);
    });

    it("ignores diacritics in names unless the search has some", () => {
        expect(matches("zoe ang")).toEqual([30]);
        expect(matches("zoë")).toEqual([30]);
        expect(matches("zöe")).toEqual([]);
    });

    it("matches words with and without diacritics as Zulip does", () => {
        const noah = make_user({user_id: 40, full_name: "Nöôáàh Ëmerson"});
        const plain_noah = make_user({user_id: 41, full_name: "Nooaah Emerson"});
        const search = (text: string): number[] => {
            const matcher = build_people_matcher(text);
            return [noah, plain_noah].filter((user) => matcher(user)).map((user) => user.user_id);
        };
        expect(search("noOa")).toEqual([40, 41]);
        expect(search("ëm")).toEqual([40]);
        expect(search("nooa em")).toEqual([40, 41]);
        expect(search("nöôáàh Ëme")).toEqual([40]);
        expect(search("noOa, nobody")).toEqual([40, 41]);
    });

    it("matches the visible email and the user id", () => {
        expect(matches("othello@")).toEqual([12]);
        expect(matches("user12")).toEqual([]);
        expect(matches("user8@")).toEqual([8]);
        expect(matches("30")).toEqual([30]);
    });

    it("matches any of several terms", () => {
        expect(matches("ham, zoe")).toEqual([8, 30]);
        expect(matches("ham|moor")).toEqual([8, 12]);
    });
});

describe("sorted_other_user_ids", () => {
    it("drops the current user unless they are the only participant", () => {
        expect(sorted_other_user_ids([12, 11, 8], 11)).toEqual([8, 12]);
        expect(sorted_other_user_ids([11], 11)).toEqual([11]);
    });

    it("counts each participant once", () => {
        expect(sorted_other_user_ids([12, 8, 12], 11)).toEqual([8, 12]);
    });
});

it("names a direct message conversation by its other participants", () => {
    expect(pm_lookup_key_from_user_ids([12, 11, 8], 11)).toBe("8,12");
    expect(pm_lookup_key_from_user_ids([11], 11)).toBe("11");
    expect(user_ids_string_to_ids_array("8,12")).toEqual([8, 12]);
});

it("finds a user by either email, in any case", () => {
    const users = {
        8: make_user({user_id: 8, email: "user8@zulip.com", delivery_email: "Hamlet@zulip.com"}),
        9: make_user({user_id: 9, email: "user9@zulip.com", delivery_email: null}),
    };
    expect(get_by_email("hamlet@ZULIP.com", {users})?.user_id).toBe(8);
    expect(get_by_email("User9@zulip.com", {users})?.user_id).toBe(9);
    expect(get_by_email("nobody@zulip.com", {users})).toBeUndefined();
});

it("finds a user by a name nobody else has", () => {
    const users = {
        8: make_user({user_id: 8, full_name: "Hamlet"}),
        9: make_user({user_id: 9, full_name: "hamlet"}),
        11: make_user({user_id: 11, full_name: "Iago"}),
    };
    expect(get_user_id_from_name("iago", {users})).toBe(11);
    expect(get_user_id_from_name("Hamlet", {users})).toBeUndefined();
    expect(get_user_id_from_name("Yorick", {users})).toBeUndefined();
    expect(is_duplicate_full_name("Hamlet", {users})).toBe(true);
    expect(is_duplicate_full_name("Iago", {users})).toBe(false);
});

it("writes mentions, with an id where the name is not enough", () => {
    const users = {
        11: make_user({user_id: 11, full_name: "Iago"}),
        20: make_user({user_id: 20, full_name: "hamlet"}),
        21: make_user({user_id: 21, full_name: "Hamlet"}),
    };
    expect(get_mention_syntax("Iago", 11, false, {users})).toBe("@**Iago**");
    expect(get_mention_syntax("Hamlet", 21, true, {users})).toBe("@_**Hamlet|21**");
    expect(get_mention_syntax("all", 23, false, {users})).toBe("@**all|23**");
    expect(get_mention_syntax("stream", undefined, false, {users})).toBe("@**channel**");
    expect(get_mention_syntax("topic", undefined, false, {users})).toBe("@**topic**");
});

it("shows the real email where there is one", () => {
    expect(get_visible_email({email: "user8@zulip.com", delivery_email: "a@b.com"})).toBe(
        "a@b.com",
    );
    expect(get_visible_email({email: "user8@zulip.com", delivery_email: null})).toBe(
        "user8@zulip.com",
    );
    expect(get_visible_email({email: "user8@zulip.com", delivery_email: ""})).toBe(
        "user8@zulip.com",
    );
});

it("asks for the permission of anyone in a conversation, unless with bots alone", () => {
    const can_message = (allowed_ids: number[], user_ids: number[]): boolean => {
        const state = make_app_state({
            user_groups: make_system_group("everyone", {members: allowed_ids}),
        });
        state.realm.realm_direct_message_permission_group = system_group_ids.everyone;
        state.users[20] = make_user({user_id: 20, is_bot: true});
        return user_can_direct_message(user_ids, state);
    };
    expect(can_message([11], [8])).toBe(true);
    expect(can_message([8], [8, 12])).toBe(true);
    expect(can_message([12], [8])).toBe(false);
    expect(can_message([], [8, 20])).toBe(false);
    expect(can_message([], [11])).toBe(true);
    expect(can_message([], [20])).toBe(true);
});
