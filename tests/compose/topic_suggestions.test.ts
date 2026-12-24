import {describe, expect, it} from "vitest";

import type {TopicOption} from "../../src/compose/topic_suggestions.ts";
import {
    get_person_suggestion_for_topic_typeahead,
    get_topic_suggestions,
    should_suppress_topic_typeahead,
    wants_people,
} from "../../src/compose/topic_suggestions.ts";
import type {UserItem} from "../../src/typeahead/people_ranking.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";

const realm = {realm_empty_topic_display_name: "general chat"};

function label(option: TopicOption): string {
    if (option.type === "user") {
        return `@${option.user.full_name}`;
    }
    return `${option.topic}${option.is_new ? " (new)" : ""}`;
}

function names(query: string, topics: string[], people: UserItem[] = []): string[] {
    return get_topic_suggestions(query, topics, realm, true, people).map((option) => label(option));
}

describe("get_topic_suggestions", () => {
    const topics = ["lunch plans", "release", "Lunch", "", "brunch"];

    it("shows nothing until the user types", () => {
        expect(names("", topics)).toEqual([]);
    });

    it("puts the typed name first when it is a new topic", () => {
        expect(names("lun", topics)).toEqual(["lun (new)", "lunch plans", "Lunch"]);
        expect(names("gen", topics)).toEqual(["gen (new)", ""]);
    });

    it("shows nothing when no topic matches", () => {
        expect(names("xyz", topics)).toEqual([]);
    });

    it("keeps an exact match in its place", () => {
        expect(names("Lunch", ["Lunch", "Lunch talk"])).toEqual(["Lunch", "Lunch talk"]);
    });

    it("shows at most 50 topics", () => {
        const many = Array.from({length: 60}, (_, i) => `topic ${i}`);
        expect(get_topic_suggestions("topic", many, realm, true)).toHaveLength(50);
    });

    it("puts people last, in places taken from the topics", () => {
        const hamlet: UserItem = {type: "user", user: make_user({user_id: 8, full_name: "Ham"})};
        expect(names("lun", topics, [hamlet])).toEqual([
            "lun (new)",
            "lunch plans",
            "Lunch",
            "@Ham",
        ]);
        const many = Array.from({length: 60}, (_, i) => `topic ${i}`);
        const options = get_topic_suggestions("topic", many, realm, true, [hamlet]);
        expect(options).toHaveLength(50);
        expect(label(options.at(-1)!)).toBe("@Ham");
        // A typed topic does not hide people.
        expect(names("release", ["release"], [hamlet])).toEqual(["release", "@Ham"]);
    });
});

describe("should_suppress_topic_typeahead", () => {
    it("hides the list for a typed topic that nothing else matches", () => {
        expect(should_suppress_topic_typeahead("", ["a"], realm)).toBe(false);
        expect(should_suppress_topic_typeahead("release", ["release", "lunch"], realm)).toBe(true);
        expect(should_suppress_topic_typeahead(" Release ", ["release"], realm)).toBe(true);
        expect(should_suppress_topic_typeahead("general chat", [""], realm)).toBe(true);
        expect(should_suppress_topic_typeahead("lunch", ["lunch", "lunch plans"], realm)).toBe(
            false,
        );
        expect(should_suppress_topic_typeahead("lun", ["lunch"], realm)).toBe(false);
    });
    it("suppresses through get_topic_suggestions", () => {
        expect(get_topic_suggestions("release", ["release"], realm, true)).toEqual([]);
    });
});

describe("get_person_suggestion_for_topic_typeahead", () => {
    const base = make_app_state();
    const everyone = {direct_members: [8, 11, 12, 13, 14, 15], direct_subgroups: []};
    const state = make_app_state({
        realm: {
            ...base.realm,
            realm_direct_message_permission_group: everyone,
            realm_direct_message_initiator_group: everyone,
        },
        users: {
            ...base.users,
            13: make_user({user_id: 13, full_name: "Ophelia"}),
            14: make_user({user_id: 14, full_name: "Old Ophelia", is_active: false}),
            15: make_user({user_id: 15, full_name: "Ophelia Muted"}),
            16: make_user({user_id: 16, full_name: "Ophelia Partner"}),
        },
        muted_users: {15: 1_764_000_000},
        recent_dm_conversations: {"12,13": 30, "16": 20},
    });
    const recency = {
        latest_dm_message_id: new Map(),
        channel_senders: new Map(),
        topic_senders: new Map(),
        channel_topics: new Map(),
        topic_message_ids: new Map(),
        message_user_ids: new Set<number>(),
    };
    const suggest = (query: string, participant_ids: number[]): string[] =>
        get_person_suggestion_for_topic_typeahead(query, state, {
            participant_ids,
            recency,
            stream_id: 9,
            topic: "lunch",
        }).map((item) => item.user.full_name);

    it("offers active people the user may message, by name prefix", () => {
        expect(suggest("ophe", [13, 14, 15, 11])).toEqual(["Ophelia", "Ophelia Partner"]);
        expect(suggest("phel", [13])).toEqual([]);
        // The partners of recent direct messages fill in.
        expect(suggest("othe", [])).toEqual(["Othello, the Moor of Venice"]);
        expect(suggest("iago", [11])).toEqual([]);
    });

    it("needs more than 3 characters", () => {
        expect(wants_people("oth")).toBe(false);
        expect(wants_people("othe")).toBe(true);
    });
});
