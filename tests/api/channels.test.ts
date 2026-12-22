import {afterEach, describe, expect, it, vi} from "vitest";

import {
    archive_channel,
    create_channel,
    get_channel_subscribers,
    subscribe_users,
    unsubscribe_users,
    update_channel,
    update_subscription_properties,
    update_subscription_property,
} from "../../src/api/channels.ts";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("channel requests", () => {
    it("fetches a channel's subscribers", async () => {
        const fetch_mock = stub_fetch_sequence([success({subscribers: [8, 11]})]);
        expect(await get_channel_subscribers(account, 9)).toEqual([8, 11]);
        expect(requests_of(fetch_mock)).toEqual([
            {method: "GET", path: "/streams/9/members", params: {}},
        ]);
    });

    it("changes the user's settings for a channel", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        await update_subscription_property(account, 9, {
            property: "desktop_notifications",
            value: true,
        });
        await update_subscription_properties(account, [
            {stream_id: 9, property: "is_muted", value: false},
            {stream_id: 9, property: "email_notifications", value: false},
        ]);
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/users/me/subscriptions/properties",
                params: {
                    subscription_data: JSON.stringify([
                        {stream_id: 9, property: "desktop_notifications", value: true},
                    ]),
                },
            },
            {
                method: "POST",
                path: "/users/me/subscriptions/properties",
                params: {
                    subscription_data: JSON.stringify([
                        {stream_id: 9, property: "is_muted", value: false},
                        {stream_id: 9, property: "email_notifications", value: false},
                    ]),
                },
            },
        ]);
    });

    it("creates a channel, with JSON for its retention and topics policy", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        await create_channel(account, {
            name: "Elsinore",
            description: "",
            invite_only: false,
            is_web_public: false,
            history_public_to_subscribers: true,
            principals: [11],
            announce: false,
            is_default_stream: false,
            topics_policy: "empty_topic_only",
            message_retention_days: "unlimited",
            group_settings: {},
        });
        const [request] = requests_of(fetch_mock);
        expect(request).toMatchObject({method: "POST", path: "/users/me/subscriptions"});
        expect(request?.params).toMatchObject({
            topics_policy: '"empty_topic_only"',
            message_retention_days: '"unlimited"',
        });
    });

    it("edits a channel, with JSON for group settings and retention", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        await update_channel(account, 9, {
            new_name: "Danmark",
            is_private: true,
            folder_id: null,
            can_send_message_group: {new: 11, old: 15},
            message_retention_days: "unlimited",
        });
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "PATCH",
                path: "/streams/9",
                params: {
                    new_name: "Danmark",
                    is_private: "true",
                    folder_id: "null",
                    can_send_message_group: '{"new":11,"old":15}',
                    message_retention_days: '"unlimited"',
                },
            },
        ]);
    });

    it("archives a channel", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        await archive_channel(account, 9);
        expect(requests_of(fetch_mock)).toEqual([
            {method: "DELETE", path: "/streams/9", params: {}},
        ]);
    });

    it("subscribes and unsubscribes users", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({subscribed: {"8": ["Denmark"]}, already_subscribed: {"11": ["Denmark"]}}),
            success({subscribed: {}, already_subscribed: {}}),
            success({removed: ["Denmark"], not_removed: []}),
        ]);
        expect(
            await subscribe_users(account, "Denmark", [8, 11], {
                send_new_subscription_messages: false,
            }),
        ).toEqual({subscribed: [8], already_subscribed: [11]});
        expect(await subscribe_users(account, "Denmark", [8])).toEqual({
            subscribed: [],
            already_subscribed: [],
        });
        await unsubscribe_users(account, "Denmark", [8]);
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/users/me/subscriptions",
                params: {
                    subscriptions: '[{"name":"Denmark"}]',
                    principals: "[8,11]",
                    send_new_subscription_messages: "false",
                },
            },
            {
                method: "POST",
                path: "/users/me/subscriptions",
                params: {subscriptions: '[{"name":"Denmark"}]', principals: "[8]"},
            },
            {
                method: "DELETE",
                path: "/users/me/subscriptions",
                params: {subscriptions: '["Denmark"]', principals: "[8]"},
            },
        ]);
    });
});
