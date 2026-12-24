// Payloads captured from the Zulip development server (feature level
// 527) for iago@zulip.com, with the register parameters this client
// sends. The events come from sending, reacting to, editing, moving,
// marking and deleting a message, changing a channel's color, and
// muting a topic and clearing its policy.

import {describe, expect, it} from "vitest";

import {parse_register_response} from "../../src/api/register.ts";
import {parse_events} from "../../src/api/server_events.ts";
import {apply_events} from "../../src/state/events.ts";
import {build_initial_state} from "../../src/state/initial_state.ts";
import events_payload from "../fixtures/dev_server/events.json";
import register_payload from "../fixtures/dev_server/register.json";

describe("payloads from the development server", () => {
    it("parse a real register response", () => {
        const response = parse_register_response(register_payload);
        const state = build_initial_state(response);
        expect(state.realm.zulip_feature_level).toBe(527);
        expect(state.users[state.current_user_id]?.full_name).toBe("Iago");
        expect(Object.keys(state.channels)).toHaveLength(10);
        expect(Object.keys(state.unsubscribed_channels)).toHaveLength(7);
        expect(state.user_topics[3]?.["smoke test"]?.visibility_policy).toBe("followed");
        expect(response.drafts.map((draft) => draft.type)).toEqual(["", "", "", "stream"]);
    });

    it("parse and apply every captured event", () => {
        const batch = parse_events(events_payload.events);
        expect(batch.events.map((event) => event.type)).toEqual([
            "message",
            "reaction",
            "update_message",
            "update_message",
            "message",
            "update_message_flags",
            "update_message_flags",
            "reaction",
            "delete_message",
            "subscription",
            "subscription",
            "user_topic",
            "user_topic",
        ]);
        expect(batch.last_event_id).toBe(events_payload.events.at(-1)?.id);
        const state = build_initial_state(parse_register_response(register_payload));
        apply_events(state, batch.events);
        const sent = batch.events[0];
        if (sent?.type !== "message") {
            throw new Error("Expected a message event");
        }
        expect(sent.local_message_id).toBe("1.01");
        expect(state.messages[sent.message.id]).toBeUndefined();
    });
});
