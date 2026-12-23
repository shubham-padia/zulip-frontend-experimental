import {describe, expect, it} from "vitest";

import type {DmRecipientSuggestion} from "../../src/compose/dm_recipients.ts";
import {
    add_dm_recipient,
    add_dm_recipients_from_text,
    get_dm_recipient_suggestions,
} from "../../src/compose/dm_recipients.ts";
import type {AppState} from "../../src/state/types.ts";
import {build_recency} from "../../src/typeahead/people_ranking.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";

function make_state(): AppState {
    const base = make_app_state();
    return make_app_state({
        users: {
            ...base.users,
            13: make_user({user_id: 13, full_name: "Iago's twin", is_active: false}),
            14: make_user({user_id: 14, full_name: "Cordelia"}),
        },
        user_groups: {
            1: make_user_group({
                id: 1,
                name: "actors",
                members: [8, 11, 13],
                direct_subgroup_ids: [2],
            }),
            2: make_user_group({id: 2, name: "leads", members: [14]}),
            15: make_user_group({
                id: 15,
                name: "role:everyone",
                is_system_group: true,
                members: [8, 11, 12, 14],
            }),
        },
    });
}

function labels(items: DmRecipientSuggestion[]): string[] {
    return items.map((item) => (item.type === "user" ? item.user.full_name : item.group.name));
}

function suggest(query: string, user_ids: number[], state = make_state()): string[] {
    return labels(
        get_dm_recipient_suggestions(query, state, {
            user_ids,
            recency: build_recency(state),
            stream_id: undefined,
            topic: undefined,
        }),
    );
}

describe("get_dm_recipient_suggestions", () => {
    it("offers people and groups, but no wildcards", () => {
        expect(suggest("a", [])).toContain("actors");
        expect(suggest("all", [])).toEqual([]);
    });

    it("offers the user only while no one is chosen", () => {
        expect(suggest("iago", [])).toEqual(["Iago"]);
        expect(suggest("iago", [8])).toEqual([]);
    });

    it("leaves out the people already chosen", () => {
        expect(suggest("king", [])).toEqual(["King Hamlet"]);
        expect(suggest("king", [8])).toEqual([]);
    });
});

describe("add_dm_recipient", () => {
    const state = make_state();
    const user = (user_id: number): DmRecipientSuggestion => ({
        type: "user",
        user: state.users[user_id]!,
    });

    it("adds a person once", () => {
        expect(add_dm_recipient([8], user(12), state)).toEqual([8, 12]);
        expect(add_dm_recipient([8], user(8), state)).toEqual([8]);
    });

    it("replaces the user alone with whoever is added", () => {
        const group: DmRecipientSuggestion = {type: "user_group", group: state.user_groups[1]!};
        expect(add_dm_recipient([11], user(12), state)).toEqual([12]);
        expect(add_dm_recipient([11], user(11), state)).toEqual([11]);
        expect(add_dm_recipient([11], group, state).toSorted((a, b) => a - b)).toEqual([8, 14]);
        expect(add_dm_recipient([11, 8], user(12), state)).toEqual([11, 8, 12]);
    });

    it("adds a group's active members, but not the user", () => {
        const group: DmRecipientSuggestion = {type: "user_group", group: state.user_groups[1]!};
        expect(add_dm_recipient([14], group, state)).toEqual([14, 8]);
        expect(add_dm_recipient([], group, state).toSorted((a, b) => a - b)).toEqual([8, 14]);
    });
});

describe("add_dm_recipients_from_text", () => {
    const state = make_state();
    state.users[14]!.delivery_email = "cordelia@example.com";

    it("takes user ids and emails, and leaves the rest", () => {
        expect(
            add_dm_recipients_from_text([8], " 12 ,\nCORDELIA@example.com, 8, 99, x@y,,", state),
        ).toEqual({user_ids: [8, 12, 14], rest: "8, 99, x@y"});
        expect(add_dm_recipients_from_text([], "hamlet@zulip.com", state)).toEqual({
            user_ids: [8],
            rest: "",
        });
    });
});
