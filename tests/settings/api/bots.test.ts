import {afterEach, expect, it, vi} from "vitest";

import {
    EMBEDDED_BOT_TYPE,
    GENERIC_BOT_TYPE,
    OUTGOING_WEBHOOK_BOT_TYPE,
    create_bot,
    deactivate_bot,
    get_bot_api_key,
    regenerate_bot_api_key,
    update_bot,
} from "../../../src/settings/api/bots.ts";
import {requests_of, stub_fetch_sequence, success} from "../../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

it("creates bots with what their type needs", async () => {
    const fetch_mock = stub_fetch_sequence([success(), success(), success()]);
    const names = {full_name: "Helper", short_name: "helper"};
    await create_bot(account, {
        ...names,
        bot_type: GENERIC_BOT_TYPE,
        payload_url: "https://ignored.example.com",
        avatar: new File(["x"], "bot.png"),
    });
    await create_bot(account, {
        ...names,
        bot_type: OUTGOING_WEBHOOK_BOT_TYPE,
        payload_url: "https://hook.example.com",
    });
    await create_bot(account, {
        ...names,
        bot_type: EMBEDDED_BOT_TYPE,
        service_name: "giphy",
        config_data: {key: "12"},
    });
    expect(requests_of(fetch_mock)).toEqual(
        [
            {...names, bot_type: "1", "file-0": "bot.png"},
            {
                ...names,
                bot_type: "3",
                payload_url: '"https://hook.example.com"',
                interface_type: "1",
            },
            {...names, bot_type: "4", service_name: "giphy", config_data: '{"key":"12"}'},
        ].map((params) => ({method: "POST", path: "/bots", params})),
    );
});

it("sends only what changed of a bot", async () => {
    const fetch_mock = stub_fetch_sequence([success(), success(), success()]);
    await update_bot(account, 20, {full_name: "Aide"});
    await update_bot(account, 20, {
        role: 400,
        bot_owner_id: 8,
        service_payload_url: "https://hook.example.com",
        service_interface: 2,
        config_data: {key: "13"},
    });
    await deactivate_bot(account, 20);
    expect(requests_of(fetch_mock)).toEqual([
        {method: "PATCH", path: "/bots/20", params: {full_name: "Aide"}},
        {
            method: "PATCH",
            path: "/bots/20",
            params: {
                role: "400",
                bot_owner_id: "8",
                service_payload_url: '"https://hook.example.com"',
                service_interface: "2",
                config_data: '{"key":"13"}',
            },
        },
        {method: "DELETE", path: "/bots/20", params: {}},
    ]);
});

it("reads and replaces a bot's API key", async () => {
    const fetch_mock = stub_fetch_sequence([success({api_key: "a"}), success({api_key: "b"})]);
    expect(await get_bot_api_key(account, 20)).toBe("a");
    expect(await regenerate_bot_api_key(account, 20)).toBe("b");
    expect(requests_of(fetch_mock)).toEqual([
        {method: "GET", path: "/bots/20/api_key", params: {}},
        {method: "POST", path: "/bots/20/api_key/regenerate", params: {}},
    ]);
});
