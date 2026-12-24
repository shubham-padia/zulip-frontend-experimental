import {describe, expect, it} from "vitest";

import type {Realm} from "../../src/state/realm.ts";
import {
    can_create_new_topics_in_channel,
    can_use_empty_topic,
    is_empty_topic_only_channel,
    is_topic_creation_blocked,
} from "../../src/state/topics_policy.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";

function realm(fields: Partial<Realm> = {}): Realm {
    return {...make_app_state().realm, ...fields};
}

function with_realm(fields: Realm): AppState {
    return make_app_state({realm: fields});
}

const denmark = make_channel({stream_id: 9, name: "Denmark"});

describe("channel topics policy", () => {
    const allow = realm();
    const strict = realm({realm_topics_policy: "disable_empty_topic"});

    it("follows the organization when the channel inherits", () => {
        expect(can_use_empty_topic(with_realm(allow), denmark)).toBe(true);
        expect(can_use_empty_topic(with_realm(strict), denmark)).toBe(false);
        expect(is_empty_topic_only_channel(denmark, allow)).toBe(false);
    });

    it("lets the channel's own policy win over the organization's", () => {
        const allows = make_channel({stream_id: 1, topics_policy: "allow_empty_topic"});
        const disables = make_channel({stream_id: 2, topics_policy: "disable_empty_topic"});
        const only = make_channel({stream_id: 3, topics_policy: "empty_topic_only"});
        expect(can_use_empty_topic(with_realm(strict), allows)).toBe(true);
        expect(can_use_empty_topic(with_realm(allow), disables)).toBe(false);
        expect(can_use_empty_topic(with_realm(strict), only)).toBe(true);
        expect(is_empty_topic_only_channel(only, allow)).toBe(true);
        expect(is_empty_topic_only_channel(allows, allow)).toBe(false);
    });

    it("allows nothing in an unknown channel", () => {
        expect(can_use_empty_topic(with_realm(allow), undefined)).toBe(false);
        expect(is_empty_topic_only_channel(undefined, allow)).toBe(false);
    });
});

describe("can_create_new_topics_in_channel", () => {
    it("follows the channel's permission", () => {
        const state = make_app_state();
        const channel = make_channel({stream_id: 1});
        expect(can_create_new_topics_in_channel(state, channel)).toBe(true);
        channel.can_create_topic_group = {direct_members: [], direct_subgroups: []};
        expect(can_create_new_topics_in_channel(state, channel)).toBe(false);
        channel.can_create_topic_group = {
            direct_members: [state.current_user_id],
            direct_subgroups: [],
        };
        expect(can_create_new_topics_in_channel(state, channel)).toBe(true);
    });
});

describe("without permission to create topics", () => {
    const channel = make_channel({
        stream_id: 9,
        can_create_topic_group: {direct_members: [], direct_subgroups: []},
    });

    it("allows the empty topic only where it has messages", () => {
        const state = make_app_state();
        expect(can_use_empty_topic(state, channel)).toBe(false);
        state.topics[9]!.push({topic: "", max_message_id: 2});
        expect(can_use_empty_topic(state, channel)).toBe(true);
    });

    it("blocks a new topic once the channel's topics are known", () => {
        const state = make_app_state();
        expect(is_topic_creation_blocked(state, channel, "new")).toBe(false);
        state.fetched_topics[9] = true;
        expect(is_topic_creation_blocked(state, channel, "new")).toBe(true);
        expect(is_topic_creation_blocked(state, channel, " Lunch ")).toBe(false);
        const open = make_channel({stream_id: 9});
        expect(is_topic_creation_blocked(state, open, "new")).toBe(false);
    });
});
