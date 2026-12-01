import {describe, expect, it} from "vitest";

import {apply_realm_bot_event} from "../../src/settings/realm_bot_events.ts";
import {apply_settings_events, build_settings_data} from "../../src/settings/settings_data.ts";

function outgoing_bot(user_id: number): Record<string, unknown> {
    return {
        user_id,
        default_sending_stream: null,
        default_events_register_stream: null,
        default_all_public_streams: false,
        services: [{base_url: "http://a.example.com", interface: 1, token: "abc"}],
    };
}

describe("realm_bot events", () => {
    it("adds, updates and deletes bots", () => {
        const data = build_settings_data({realm_bots: [outgoing_bot(30)]});
        apply_settings_events(data, [
            {id: 1, type: "realm_bot", op: "add", bot: {...outgoing_bot(31), services: []}},
            {
                id: 2,
                type: "realm_bot",
                op: "update",
                bot: {user_id: 30, services: [{base_url: "http://b.example.com"}]},
            },
            {
                id: 3,
                type: "realm_bot",
                op: "update",
                bot: {user_id: 30, default_sending_stream: "a"},
            },
            {id: 4, type: "realm_bot", op: "update", bot: {user_id: 31, services: [{token: "x"}]}},
        ]);
        expect(data["realm_bots"]).toEqual([
            {
                ...outgoing_bot(30),
                default_sending_stream: "a",
                services: [{base_url: "http://b.example.com", interface: 1, token: "abc"}],
            },
            {...outgoing_bot(31), services: []},
        ]);
        apply_settings_events(data, [{id: 5, type: "realm_bot", op: "delete", bot: {user_id: 30}}]);
        expect(data["realm_bots"]).toEqual([{...outgoing_bot(31), services: []}]);
    });

    it("replaces a bot added again", () => {
        const data = build_settings_data({realm_bots: [outgoing_bot(30)]});
        apply_realm_bot_event(data, {type: "realm_bot", op: "add", bot: {user_id: 30}});
        expect(data["realm_bots"]).toEqual([{user_id: 30}]);
    });

    it("starts a list when register sent none, and ignores other shapes", () => {
        const data = build_settings_data({});
        apply_realm_bot_event(data, {type: "realm_bot", op: "remove", bot: {user_id: 30}});
        expect(data["realm_bots"]).toBeUndefined();
        apply_realm_bot_event(data, {type: "realm_bot", op: "add", bot: {user_id: 30}});
        expect(data["realm_bots"]).toEqual([{user_id: 30}]);
    });
});
