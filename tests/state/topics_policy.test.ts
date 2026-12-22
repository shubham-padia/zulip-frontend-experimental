import {describe, expect, it} from "vitest";

import {
    can_create_new_topics_in_channel,
    can_use_empty_topic,
    is_empty_topic_only_channel,
} from "../../src/state/topics_policy.ts";
import type {Realm} from "../../src/state/types.ts";
import {make_app_state, make_channel, make_user_group} from "../fixtures/app_state.ts";

function realm(fields: Partial<Realm> = {}): Realm {
    return {...make_app_state().realm, ...fields};
}

const denmark = make_channel({stream_id: 9, name: "Denmark"});

describe("channel topics policy", () => {
    const allow = realm();
    const strict = realm({realm_topics_policy: "disable_empty_topic"});

    it("follows the organization when the channel inherits", () => {
        expect(can_use_empty_topic(denmark, allow)).toBe(true);
        expect(can_use_empty_topic(denmark, strict)).toBe(false);
        expect(is_empty_topic_only_channel(denmark, allow)).toBe(false);
    });

    it("lets the channel's own policy win over the organization's", () => {
        const allows = make_channel({stream_id: 1, topics_policy: "allow_empty_topic"});
        const disables = make_channel({stream_id: 2, topics_policy: "disable_empty_topic"});
        const only = make_channel({stream_id: 3, topics_policy: "empty_topic_only"});
        expect(can_use_empty_topic(allows, strict)).toBe(true);
        expect(can_use_empty_topic(disables, allow)).toBe(false);
        expect(can_use_empty_topic(only, strict)).toBe(true);
        expect(is_empty_topic_only_channel(only, allow)).toBe(true);
        expect(is_empty_topic_only_channel(allows, allow)).toBe(false);
    });

    it("allows nothing in an unknown channel", () => {
        expect(can_use_empty_topic(undefined, allow)).toBe(false);
        expect(is_empty_topic_only_channel(undefined, allow)).toBe(false);
    });
});

describe("can_create_new_topics_in_channel", () => {
    it("follows the channel's permission", () => {
        const state = make_app_state();
        state.user_groups[15] = make_user_group({
            id: 15,
            name: "role:everyone",
            is_system_group: true,
            members: [state.current_user_id],
        });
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
