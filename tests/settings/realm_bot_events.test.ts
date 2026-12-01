import {describe, expect, it} from "vitest";

import {apply_settings_events, build_settings_data} from "../../src/settings/settings_data.ts";

const webhook_bot = {
    user_id: 30,
    default_sending_stream: null,
    default_events_register_stream: null,
    default_all_public_streams: false,
    services: [{base_url: "https://example.com/hook", token: "abc", interface: 1}],
};

describe("realm_bot events", () => {
    it("add, update and delete bots in realm_bots", () => {
        const data = build_settings_data({realm_bots: []});
        apply_settings_events(data, [
            {id: 1, type: "realm_bot", op: "add", bot: webhook_bot},
            {
                id: 2,
                type: "realm_bot",
                op: "update",
                bot: {user_id: 30, default_sending_stream: "devel", services: [{interface: 2}]},
            },
        ]);
        expect(data["realm_bots"]).toEqual([
            {
                ...webhook_bot,
                default_sending_stream: "devel",
                services: [{base_url: "https://example.com/hook", token: "abc", interface: 2}],
            },
        ]);
        apply_settings_events(data, [
            {id: 3, type: "realm_bot", op: "add", bot: {...webhook_bot, services: []}},
        ]);
        expect(data["realm_bots"]).toEqual([{...webhook_bot, services: []}]);
        apply_settings_events(data, [
            {id: 4, type: "realm_bot", op: "update", bot: {user_id: 30, services: [{token: "x"}]}},
        ]);
        expect(data["realm_bots"]).toEqual([{...webhook_bot, services: [{token: "x"}]}]);
        apply_settings_events(data, [
            {id: 5, type: "realm_bot", op: "update", bot: {user_id: 30, services: []}},
            {id: 6, type: "realm_bot", op: "delete", bot: {user_id: 30}},
            {id: 7, type: "realm_bot", op: "delete", bot: {user_id: 30}},
        ]);
        expect(data["realm_bots"]).toEqual([]);
    });

    it("ignores updates of unknown bots and events of another shape", () => {
        const data = build_settings_data({});
        apply_settings_events(data, [
            {id: 1, type: "realm_bot", op: "update", bot: {user_id: 9, full_name: "X"}},
            {id: 2, type: "realm_bot", op: "remove", bot: {user_id: 9}},
        ]);
        expect(data["realm_bots"]).toEqual([]);
    });
});
