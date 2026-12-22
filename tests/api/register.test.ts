import {afterEach, describe, expect, it, vi} from "vitest";

import {UnsupportedServerError, min_zulip_feature_level, register} from "../../src/api/register.ts";
import {register_payload, requests_of, stub_fetch_sequence} from "../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("register", () => {
    it("asks only for the state and events the client uses", async () => {
        const fetch_mock = stub_fetch_sequence([[200, register_payload()]]);
        await register(account);
        const [request] = requests_of(fetch_mock);
        expect(request!.method).toBe("POST");
        expect(request!.path).toBe("/register");
        const params = request!.params;
        expect(params["apply_markdown"]).toBe("true");
        expect(params["client_gravatar"]).toBe("false");
        expect(params["slim_presence"]).toBe("true");
        expect(params["presence_history_limit_days"]).toBe("365");
        expect(JSON.parse(params["fetch_event_types"]!)).toEqual([
            "channel_folders",
            "custom_profile_fields",
            "default_streams",
            "drafts",
            "giphy",
            "klipy",
            "message",
            "muted_users",
            "navigation_views",
            "onboarding_steps",
            "presence",
            "realm",
            "realm_emoji",
            "realm_incoming_webhook_bots",
            "realm_linkifiers",
            "realm_user",
            "realm_user_groups",
            "recent_private_conversations",
            "reminders",
            "saved_snippets",
            "scheduled_messages",
            "starred_messages",
            "subscription",
            "tenor",
            "update_message_flags",
            "user_settings",
            "user_status",
            "user_topic",
            "stop_words",
            "alert_words",
            "giphy",
            "klipy",
            "realm_billing",
            "realm_bot",
            "realm_domains",
            "realm_embedded_bots",
            "realm_playgrounds",
            "realm_user_settings_defaults",
            "stream",
            "tenor",
            "video_calls",
        ]);
        expect(JSON.parse(params["event_types"]!)).toEqual([
            "channel_folder",
            "custom_profile_fields",
            "default_streams",
            "delete_message",
            "drafts",
            "message",
            "muted_users",
            "navigation_view",
            "onboarding_steps",
            "presence",
            "reaction",
            "realm",
            "realm_emoji",
            "realm_linkifiers",
            "realm_user",
            "reminders",
            "restart",
            "saved_snippets",
            "scheduled_messages",
            "stream",
            "submessage",
            "subscription",
            "typing",
            "typing_edit_message",
            "update_message",
            "update_message_flags",
            "url_embed_data",
            "user_group",
            "user_settings",
            "user_status",
            "user_topic",
            "web_reload_client",
            "alert_words",
            "attachment",
            "invites_changed",
            "realm_bot",
            "realm_domains",
            "realm_export",
            "realm_export_consent",
            "realm_playgrounds",
            "realm_user_settings_defaults",
            "has_google_meet_token",
            "has_webex_token",
            "has_zoom_token",
        ]);
        expect(JSON.parse(params["client_capabilities"]!)).toMatchObject({
            bulk_message_deletion: true,
            empty_topic_name: true,
            user_avatar_url_field_optional: false,
            archived_channels: true,
        });
    });

    it("parses a response with fields the client ignores", async () => {
        stub_fetch_sequence([[200, register_payload()]]);
        const response = await register(account);
        expect(response.queue_id).toBe("1764500000:1");
        expect(response.user_id).toBe(11);
        expect(response.subscriptions[0]).toEqual({
            stream_id: 9,
            name: "Denmark",
            description: "",
            rendered_description: "",
            color: "#76ce90",
            invite_only: false,
            is_web_public: false,
            is_muted: false,
            pin_to_top: false,
            folder_id: null,
            is_recently_active: true,
            topics_policy: "inherit",
            subscriber_count: 10,
            default_code_block_language: "",
            can_subscribe_group: 9,
            can_add_subscribers_group: 9,
            can_administer_channel_group: 9,
            can_move_messages_out_of_channel_group: 9,
            can_move_messages_within_channel_group: 9,
            can_delete_any_message_group: 9,
            can_delete_own_message_group: 9,
            can_resolve_topics_group: 9,
            can_send_message_group: 15,
            can_remove_subscribers_group: 11,
            history_public_to_subscribers: true,
            date_created: 1_764_000_000,
            creator_id: null,
            message_retention_days: null,
            stream_weekly_traffic: null,
            is_archived: false,
            desktop_notifications: null,
            audible_notifications: null,
            push_notifications: null,
            email_notifications: null,
            wildcard_mentions_notify: null,
        });
        expect(response.unread_msgs.huddles).toEqual([
            {user_ids_string: "8,11,12", unread_message_ids: [36]},
        ]);
    });

    it("passes an abort signal through", async () => {
        const fetch_mock = stub_fetch_sequence([[200, register_payload()]]);
        const controller = new AbortController();
        await register(account, controller.signal);
        expect(fetch_mock.mock.calls[0]![1]!.signal).toBe(controller.signal);
    });

    it("rejects a response without the requested state", async () => {
        stub_fetch_sequence([[200, register_payload({unread_msgs: undefined})]]);
        await expect(register(account)).rejects.toThrow();
    });

    it("rejects a server older than the minimum feature level", async () => {
        // An old server may also lack fields the schema requires.
        stub_fetch_sequence([
            [
                200,
                register_payload({
                    zulip_feature_level: min_zulip_feature_level - 1,
                    event_queue_longpoll_timeout_seconds: undefined,
                }),
            ],
        ]);
        const rejection = expect(register(account)).rejects;
        await rejection.toBeInstanceOf(UnsupportedServerError);
        stub_fetch_sequence([
            [200, register_payload({zulip_feature_level: min_zulip_feature_level - 1})],
        ]);
        await expect(register(account)).rejects.toMatchObject({
            zulip_feature_level: min_zulip_feature_level - 1,
            queue_id: "1764500000:1",
        });
    });

    it("accepts a server at the minimum feature level", async () => {
        stub_fetch_sequence([
            [200, register_payload({zulip_feature_level: min_zulip_feature_level})],
        ]);
        await expect(register(account)).resolves.toMatchObject({
            zulip_feature_level: min_zulip_feature_level,
        });
    });
});
