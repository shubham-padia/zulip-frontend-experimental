import {describe, expect, it} from "vitest";

import {is_topic_reply_blocked, reply_blocked_reason} from "../../src/compose/reply_permission.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_system_group, system_group_ids} from "../fixtures/example_group.ts";

const {nobody, everyone} = system_group_ids;

function make_state(fields: Partial<AppState> = {}): AppState {
    const state = make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark", can_send_message_group: everyone}),
            10: make_channel({stream_id: 10, name: "Announce", can_send_message_group: nobody}),
        },
        archived_channels: {
            30: make_channel({
                stream_id: 30,
                name: "Old",
                is_archived: true,
                can_send_message_group: everyone,
            }),
        },
        user_groups: {
            ...make_system_group("nobody"),
            ...make_system_group("everyone", {members: [8, 11, 12]}),
        },
        ...fields,
    });
    state.realm.realm_direct_message_permission_group = nobody;
    return state;
}

const topic = (channel_id: number): Narrow => ({kind: "topic", channel_id, topic: "lunch"});
const not_in_channel = "You do not have permission to post in this channel.";

describe("reply_blocked_reason", () => {
    it("says why the user may not write to a topic", () => {
        const state = make_state();
        expect(reply_blocked_reason(topic(9), state)).toBeUndefined();
        expect(reply_blocked_reason(topic(10), state)).toBe(not_in_channel);
        expect(reply_blocked_reason(topic(30), state)).toBe(not_in_channel);
        expect(reply_blocked_reason(topic(99), state)).toBeUndefined();
        expect(is_topic_reply_blocked(topic(10), state)).toBe(true);
        expect(is_topic_reply_blocked(topic(9), state)).toBe(false);
    });

    it("lets the user pick another channel from one without a topic", () => {
        const state = make_state();
        expect(reply_blocked_reason({kind: "channel", channel_id: 10}, state)).toBeUndefined();
        expect(reply_blocked_reason(undefined, state)).toBeUndefined();
    });

    it("says why the user may not write to people", () => {
        const state = make_state();
        const dm: Narrow = {kind: "dm", user_ids: [8]};
        expect(reply_blocked_reason(dm, state)).toMatch(/direct messages/i);
        expect(is_topic_reply_blocked(dm, state)).toBe(false);
    });

    it("leaves spectators to log in", () => {
        expect(reply_blocked_reason(topic(10), make_state({is_spectator: true}))).toBeUndefined();
    });
});
