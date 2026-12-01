import {describe, expect, it} from "vitest";

import {register_response_schema} from "../../src/api/register.ts";
import {build_initial_state} from "../../src/state/initial_state.ts";
import {register_payload, server_subscription} from "../fixtures/server_payloads.ts";

function build(fields: Record<string, unknown> = {}): ReturnType<typeof build_initial_state> {
    return build_initial_state(register_response_schema.parse(register_payload(fields)));
}

describe("build_initial_state", () => {
    it("takes the realm and the current user from register", () => {
        const state = build();
        expect(state.realm).toEqual({
            realm_name: "Zulip Dev",
            realm_icon_url: "/static/images/logo/zulip-icon-square.svg",
            zulip_feature_level: 527,
            max_message_length: 10_000,
            max_topic_length: 60,
            realm_topics_policy: "allow_empty_topic",
            realm_empty_topic_display_name: "general chat",
            server_emoji_data_url: "http://localhost:9991/static/generated/emoji/emoji_api.json",
            realm_default_code_block_language: "",
            realm_can_mention_many_users_group: 11,
            realm_direct_message_permission_group: 15,
            realm_direct_message_initiator_group: {direct_members: [8], direct_subgroups: [15]},
        });
        expect(state.current_user_id).toBe(11);
        expect(state.messages).toEqual({});
        expect(state.narrows).toEqual({});
    });

    it("reads the topics policy from realm_mandatory_topics on old servers", () => {
        for (const mandatory of [true, false]) {
            const state = build({
                realm_topics_policy: undefined,
                realm_mandatory_topics: mandatory,
            });
            expect(state.realm.realm_topics_policy).toBe(
                mandatory ? "disable_empty_topic" : "allow_empty_topic",
            );
        }
        expect(build({realm_topics_policy: "disable_empty_topic"}).realm.realm_topics_policy).toBe(
            "disable_empty_topic",
        );
    });

    it("keeps active, deactivated and cross-realm users", () => {
        const state = build();
        expect(Object.keys(state.users).map(Number)).toEqual([1, 8, 11, 12, 20]);
        expect(state.users[8]).toEqual({
            user_id: 8,
            full_name: "King Hamlet",
            email: "hamlet@zulip.com",
            avatar_url: "/avatar/8",
            is_bot: false,
            is_active: true,
        });
        expect(state.users[20]?.is_active).toBe(false);
        expect(state.users[1]?.is_bot).toBe(true);
    });

    it("defaults a missing avatar URL to null", () => {
        const state = build({
            realm_users: [
                {user_id: 8, full_name: "King Hamlet", email: "hamlet@zulip.com", is_bot: false},
            ],
        });
        expect(state.users[8]?.avatar_url).toBeNull();
    });

    it("takes the custom emoji", () => {
        const state = build();
        expect(state.realm_emoji).toEqual({
            "1": {
                id: "1",
                name: "green_tick",
                source_url: "/user_avatars/2/emoji/images/1.png",
                still_url: null,
                deactivated: false,
            },
        });
    });

    it("takes the user groups by id", () => {
        expect(build().user_groups[15]).toEqual({
            id: 15,
            name: "role:members",
            description: "Members of this organization",
            members: [8, 11, 12],
            direct_subgroup_ids: [],
            is_system_group: true,
            can_mention_group: 9,
            deactivated: false,
        });
    });

    it("takes the recent direct message conversations", () => {
        expect(build().recent_dm_conversations).toEqual({"8": 35, "8,12": 20, "": 5});
    });

    it("takes the muted users", () => {
        expect(build().muted_user_ids).toEqual([20]);
    });

    it("takes the user settings the client uses", () => {
        expect(build().user_settings).toEqual({
            enter_sends: false,
            twenty_four_hour_time: true,
            emojiset: "google",
        });
    });

    it("takes the topic visibility policies by lower-case topic", () => {
        const state = build({
            user_topics: [
                {stream_id: 9, topic_name: "Dinner", last_updated: 1, visibility_policy: 1},
                {stream_id: 9, topic_name: "lunch", last_updated: 1, visibility_policy: 2},
                {stream_id: 10, topic_name: "plays", last_updated: 1, visibility_policy: 3},
                // Not a policy this client knows.
                {stream_id: 10, topic_name: "acts", last_updated: 1, visibility_policy: 7},
            ],
        });
        expect(state.user_topics).toEqual({
            9: {dinner: "muted", lunch: "unmuted"},
            10: {plays: "followed"},
        });
    });

    it("keeps subscribed channels", () => {
        const state = build();
        expect(state.channels[10]).toEqual({
            stream_id: 10,
            name: "Verona",
            description: "",
            rendered_description: "",
            color: "#c2726a",
            invite_only: false,
            is_web_public: false,
            is_muted: false,
            pin_to_top: false,
            topics_policy: "inherit",
        });
    });

    it("takes each channel's topics policy, or inherit from older servers", () => {
        const state = build({
            subscriptions: [
                {...server_subscription(9, "Denmark", "#76ce90"), topics_policy: undefined},
                {
                    ...server_subscription(10, "Verona", "#c2726a"),
                    topics_policy: "disable_empty_topic",
                },
            ],
        });
        expect(state.channels[9]?.topics_policy).toBe("inherit");
        expect(state.channels[10]?.topics_policy).toBe("disable_empty_topic");
    });

    it("seeds each channel's topics from its unread messages", () => {
        const state = build();
        expect(state.topics).toEqual({
            9: [
                {topic: "dinner", max_message_id: 34},
                {topic: "lunch", max_message_id: 30},
            ],
            10: [],
        });
    });

    it("records where each unread message is", () => {
        const state = build();
        expect(state.unread_message_ids).toEqual({
            30: true,
            31: true,
            33: true,
            34: true,
            35: true,
            36: true,
        });
        expect(state.unread_channel_messages).toEqual({
            30: {stream_id: 9, topic: "lunch"},
            33: {stream_id: 9, topic: "dinner"},
            34: {stream_id: 9, topic: "dinner"},
        });
        expect(state.unread_topic_counts).toEqual({9: {lunch: 1, dinner: 2}});
        expect(state.unread_direct_message_count).toBe(3);
    });

    it("lists no topics for channels that are not subscribed", () => {
        const state = build({
            unread_msgs: {
                pms: [],
                streams: [{stream_id: 77, topic: "old", unread_message_ids: [5]}],
                huddles: [],
                mentions: [],
                old_unreads_missing: false,
            },
        });
        expect(state.unread_channel_messages[5]).toEqual({stream_id: 77, topic: "old"});
        expect(state.topics[77]).toBeUndefined();
    });
});
