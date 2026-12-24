import {describe, expect, it} from "vitest";
import * as z from "zod/mini";

import {parse_register_response} from "../../src/api/register.ts";
import {build_initial_state, web_home_view_code} from "../../src/state/initial_state.ts";
import {make_channel_folder} from "../fixtures/example_channel_folder.ts";
import {register_payload, server_subscription, server_user} from "../fixtures/server_payloads.ts";

function build(fields: Record<string, unknown> = {}): ReturnType<typeof build_initial_state> {
    return build_initial_state(parse_register_response(register_payload(fields)));
}

describe("build_initial_state", () => {
    it("takes the realm and the current user from register", () => {
        const state = build();
        expect(state.realm).toEqual({
            realm_name: "Zulip Dev",
            realm_icon_url: "/static/images/logo/zulip-icon-square.svg",
            realm_url: "http://localhost:9991",
            realm_default_external_accounts: {},
            zulip_feature_level: 527,
            max_message_length: 10_000,
            max_topic_length: 60,
            max_file_upload_size_mib: 25,
            server_typing_started_wait_period_milliseconds: 10_000,
            server_typing_stopped_wait_period_milliseconds: 5000,
            server_typing_started_expiry_period_milliseconds: 15_000,
            realm_topics_policy: "allow_empty_topic",
            realm_empty_topic_display_name: "general chat",
            realm_enable_guest_user_indicator: true,
            realm_waiting_period_threshold: 0,
            realm_enable_guest_user_dm_warning: true,
            realm_presence_disabled: false,
            server_supported_permission_settings: {realm: {}, stream: {}, group: {}},
            demo_organization_scheduled_deletion_date: undefined,
            server_needs_upgrade: false,
            server_presence_ping_interval_seconds: 60,
            server_presence_offline_threshold_seconds: 140,
            server_emoji_data_url: "http://localhost:9991/static/generated/emoji/emoji_api.json",
            realm_default_code_block_language: "",
            realm_can_mention_many_users_group: 11,
            realm_can_add_subscribers_group: 15,
            realm_direct_message_permission_group: 15,
            realm_direct_message_initiator_group: {direct_members: [8], direct_subgroups: [15]},
            realm_can_create_public_channel_group: 15,
            realm_can_create_private_channel_group: 15,
            realm_can_create_web_public_channel_group: 11,
            realm_can_invite_users_group: 14,
            realm_create_multiuse_invite_group: 11,
            realm_can_manage_all_groups: 10,
            realm_enable_spectator_access: false,
            server_web_public_streams_enabled: true,
            max_stream_name_length: 60,
            max_stream_description_length: 1024,
            stop_words: ["a", "the"],
            max_reminder_note_length: 1000,
            realm_allow_message_editing: true,
            realm_message_content_edit_limit_seconds: 600,
            realm_message_content_delete_limit_seconds: null,
            realm_move_messages_within_stream_limit_seconds: 604_800,
            realm_move_messages_between_streams_limit_seconds: 604_800,
            realm_can_delete_any_message_group: 11,
            realm_can_delete_own_message_group: 15,
            realm_can_move_messages_between_channels_group: 14,
            realm_can_move_messages_between_topics_group: 15,
            realm_can_resolve_topics_group: 15,
            realm_message_edit_history_visibility_policy: "all",
            realm_enable_read_receipts: true,
            realm_can_create_groups: 14,
            realm_can_access_all_users_group: 15,
            realm_welcome_message_custom_text: "",
            realm_default_streams: [],
            gif_provider: {name: "giphy", api_key: "giphy-key"},
            realm_gif_rating_policy: 2,
            gif_rating_policy_options: {disabled: 0, g: 1, pg: 2},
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

    it("reads the edit history policy from realm_allow_edit_history on old servers", () => {
        for (const allow of [true, false]) {
            const state = build({
                realm_message_edit_history_visibility_policy: undefined,
                realm_allow_edit_history: allow,
            });
            expect(state.realm.realm_message_edit_history_visibility_policy).toBe(
                allow ? "all" : "none",
            );
        }
        expect(
            build({realm_message_edit_history_visibility_policy: "moves"}).realm
                .realm_message_edit_history_visibility_policy,
        ).toBe("moves");
    });

    it("does not warn about guests in direct messages on old servers", () => {
        expect(
            build({realm_enable_guest_user_dm_warning: undefined}).realm
                .realm_enable_guest_user_dm_warning,
        ).toBe(false);
    });

    it("takes the one-time notices to show", () => {
        expect(build().one_time_notices).toEqual({visibility_policy_banner: true});
        expect(build({onboarding_steps: undefined}).one_time_notices).toEqual({});
    });

    it("keeps active, deactivated and cross-realm users", () => {
        const state = build();
        expect(Object.keys(state.users).map(Number)).toEqual([1, 8, 11, 12, 20]);
        expect(state.users[8]).toEqual({
            user_id: 8,
            full_name: "King Hamlet",
            email: "hamlet@zulip.com",
            avatar_url: "/avatar/8",
            avatar_version: 1,
            is_bot: false,
            is_active: true,
            is_guest: false,
            role: 400,
            delivery_email: null,
            timezone: "Europe/Copenhagen",
            profile_data: {1: {value: "+1-555-0100", rendered_value: "<p>+1-555-0100</p>"}},
            date_joined: "2026-01-01T00:00:00+00:00",
            bot_type: null,
            bot_owner_id: null,
            is_system_bot: false,
            is_imported_stub: false,
            is_deleted: false,
        });
        expect(state.users[20]?.is_active).toBe(false);
        expect(state.users[1]?.is_bot).toBe(true);
    });

    it("keeps whether an imported account is unclaimed, from feature level 433", () => {
        const state = build({
            realm_users: [
                {...server_user(8, "King Hamlet", "hamlet@zulip.com"), is_imported_stub: true},
            ],
        });
        expect(state.users[8]?.is_imported_stub).toBe(true);
        expect(build().users[8]?.is_imported_stub).toBe(false);
        const deleted = build({
            realm_non_active_users: [
                {...server_user(77, "Deleted user", "deleted@zulip.com"), is_deleted: true},
            ],
        });
        expect(deleted.users[77]?.is_deleted).toBe(true);
    });

    it("keeps bots' details and the external account sites", () => {
        const state = build({
            cross_realm_bots: [
                {
                    user_id: 1,
                    full_name: "Notification Bot",
                    email: "notification-bot@zulip.com",
                    is_bot: true,
                    is_guest: false,
                    role: 400,
                    bot_type: 1,
                    bot_owner_id: null,
                    is_system_bot: true,
                },
            ],
            realm_default_external_accounts: {
                github: {url_pattern: "https://github.com/%(username)s"},
            },
        });
        expect(state.users[1]).toMatchObject({
            bot_type: 1,
            bot_owner_id: null,
            is_system_bot: true,
            date_joined: "",
        });
        expect(state.realm.realm_default_external_accounts).toEqual({
            github: "https://github.com/%(username)s",
        });
    });

    it("defaults a missing avatar URL and real email to null", () => {
        const state = build({
            realm_users: [
                {
                    user_id: 8,
                    full_name: "King Hamlet",
                    email: "hamlet@zulip.com",
                    is_bot: false,
                    is_guest: true,
                    role: 600,
                },
            ],
        });
        expect(state.users[8]).toMatchObject({
            avatar_url: null,
            delivery_email: null,
            is_guest: true,
            timezone: "",
            profile_data: {},
        });
    });

    it("keeps the custom profile fields, in their order", () => {
        const state = build();
        expect(state.custom_profile_fields).toEqual([
            {
                id: 1,
                type: 1,
                order: 1,
                name: "Phone number",
                hint: "",
                field_data: "",
                display_in_profile_summary: false,
                required: false,
                editable_by_user: true,
                use_for_user_matching: false,
            },
            {
                id: 2,
                type: 3,
                order: 2,
                name: "Favorite editor",
                hint: "",
                field_data: JSON.stringify({emacs: {text: "Emacs", order: "1"}}),
                display_in_profile_summary: true,
                required: false,
                editable_by_user: true,
                use_for_user_matching: false,
            },
        ]);
    });

    it("keeps the bot type and owner of bots", () => {
        const state = build({
            realm_users: [
                {
                    user_id: 30,
                    full_name: "Webhook Bot",
                    email: "webhook-bot@zulip.com",
                    is_bot: true,
                    is_guest: false,
                    role: 400,
                    bot_type: 2,
                    bot_owner_id: 8,
                },
            ],
        });
        expect(state.users[30]).toMatchObject({bot_type: 2, bot_owner_id: 8});
    });

    it("takes users' presence, with the server's time", () => {
        const state = build();
        expect(state.presences).toEqual({
            8: {
                active_timestamp: 1_764_499_990,
                idle_timestamp: 1_764_499_990,
                server_timestamp: 1_764_500_000,
            },
            12: {
                active_timestamp: 1_764_490_000,
                idle_timestamp: 1_764_499_900,
                server_timestamp: 1_764_500_000,
            },
        });
        expect(state.presence_last_update_id).toBe(42);
    });

    it("takes users' status texts and emoji", () => {
        const state = build();
        expect(state.user_status_texts).toEqual({8: "In a meeting"});
        expect(state.user_status_emoji).toEqual({
            8: {emoji_name: "calendar", emoji_code: "1f4c6", reaction_type: "unicode_emoji"},
        });
    });

    it("takes the users the current user muted", () => {
        expect(build().muted_users).toEqual({12: 1_764_000_000});
    });

    it("takes the linkifiers", () => {
        expect(build().realm_linkifiers).toEqual([
            {
                id: 1,
                pattern: "#D(?P<id>[0-9]{2,8})",
                url_template: "https://github.com/zulip/zulip-desktop/pull/{id}",
                example_input: null,
                reverse_template: null,
                alternative_url_templates: [],
            },
        ]);
    });

    it("picks the GIF provider as the web app does", () => {
        expect(build({tenor_api_key: "tenor-key"}).realm.gif_provider).toEqual({
            name: "tenor",
            api_key: "tenor-key",
        });
        expect(build({klipy_api_key: "klipy-key"}).realm.gif_provider).toEqual({
            name: "klipy",
            api_key: "klipy-key",
        });
        expect(build({giphy_api_key: ""}).realm.gif_provider).toBeUndefined();
    });

    it("takes the GIF rating policy of servers before feature level 453", () => {
        const state = build({
            realm_gif_rating_policy: undefined,
            realm_giphy_rating: 3,
            gif_rating_policy_options: undefined,
            giphy_rating_options: {disabled: {id: 0}, "pg-13": {id: 3}},
        });
        expect(state.realm.realm_gif_rating_policy).toBe(3);
        expect(state.realm.gif_rating_policy_options).toEqual({disabled: 0, "pg-13": 3});
    });

    it("takes the saved snippets, by id", () => {
        expect(build().saved_snippets).toEqual({
            3: {
                id: 3,
                title: "Welcome",
                content: "Welcome to the team!",
                date_created: 1_764_000_000,
            },
        });
    });

    it("takes the navigation views, by fragment, or none before feature level 390", () => {
        expect(
            build({
                navigation_views: [{fragment: "narrow/is/starred", is_pinned: false}],
            }).navigation_views,
        ).toEqual({"narrow/is/starred": {fragment: "narrow/is/starred", is_pinned: false}});
        expect(build({navigation_views: undefined}).navigation_views).toEqual({});
    });

    it("takes the incoming webhook integrations, with older servers' validator", () => {
        expect(build().incoming_webhook_integrations).toEqual([
            {
                name: "github",
                display_name: "GitHub",
                all_event_types: ["push", "pull_request"],
                url_options: [{key: "branches", label: "Branches", input_type: "text"}],
            },
            {
                name: "sentry",
                display_name: "Sentry",
                all_event_types: null,
                url_options: [{key: "ignore_private", label: "Ignore", input_type: "checkbox"}],
            },
        ]);
        expect(
            build({
                realm_incoming_webhook_bots: [
                    {name: "x", display_name: "X", all_event_types: null},
                ],
            }).incoming_webhook_integrations,
        ).toEqual([{name: "x", display_name: "X", all_event_types: null, url_options: []}]);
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
                author_id: 11,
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
            creator_id: null,
            date_created: null,
            can_add_members_group: 9,
            can_join_group: 9,
            can_leave_group: 9,
            can_manage_group: 9,
            can_mention_group: 9,
            can_remove_members_group: 9,
            deactivated: false,
        });
    });

    it("takes the recent direct message conversations", () => {
        expect(build().recent_dm_conversations).toEqual({"8": 35, "8,12": 20, "11": 5});
    });

    it("takes the user settings the client uses", () => {
        expect(build().user_settings).toEqual({
            enter_sends: false,
            twenty_four_hour_time: true,
            presence_enabled: true,
            fluid_layout_width: true,
            send_private_typing_notifications: true,
            send_stream_typing_notifications: false,
            receives_typing_notifications: true,
            emojiset: "google",
            starred_message_counts: true,
            web_home_view: "inbox",
            demote_inactive_streams: "automatic",
            web_left_sidebar_show_channel_folders: true,
            web_left_sidebar_unreads_count_summary: true,
            translate_emoticons: false,
            web_right_click_opens_message_actions_menu: false,
            display_emoji_reaction_users: true,
            web_escape_navigates_to_home_view: true,
            enable_desktop_notifications: true,
            enable_sounds: true,
            enable_stream_desktop_notifications: false,
            enable_stream_audible_notifications: false,
            enable_stream_push_notifications: false,
            enable_stream_email_notifications: false,
            wildcard_mentions_notify: true,
            enable_followed_topic_desktop_notifications: true,
            enable_followed_topic_audible_notifications: true,
            enable_followed_topic_wildcard_mentions_notify: true,
            pm_content_in_desktop_notifications: false,
            notification_sound: "ding",
            enable_drafts_synchronization: true,
            web_mark_read_on_scroll_policy: "always",
            web_stream_unreads_count_display_policy: "unmuted_channels",
            desktop_icon_count_display: "all_messages",
            user_list_style: "with_avatar",
            web_channel_default_view: "top_topic",
            web_navigate_to_sent_message: true,
            default_language: "en",
        });
    });

    it("reads the channel default view, with the top topic for an unknown code", () => {
        const view = (code: number): unknown => {
            const payload = register_payload();
            const user_settings = z.record(z.string(), z.unknown()).parse(payload["user_settings"]);
            return build({user_settings: {...user_settings, web_channel_default_view: code}})
                .user_settings.web_channel_default_view;
        };
        expect([1, 2, 3, 4, 9].map((code) => view(code))).toEqual([
            "top_topic",
            "channel_feed",
            "list_of_topics",
            "top_unread_topic",
            "top_topic",
        ]);
    });

    it("reads the user list style, with avatars for an unknown code", () => {
        const style = (code: number): unknown => {
            const payload = register_payload();
            const user_settings = z.record(z.string(), z.unknown()).parse(payload["user_settings"]);
            return build({user_settings: {...user_settings, user_list_style: code}}).user_settings
                .user_list_style;
        };
        expect([1, 2, 3, 9].map((code) => style(code))).toEqual([
            "compact",
            "with_status",
            "with_avatar",
            "with_avatar",
        ]);
    });

    it("reads the left sidebar's settings, with defaults for unknown values", () => {
        const settings = (fields: Record<string, unknown>): Record<string, unknown> => {
            const payload = register_payload();
            const user_settings = z.record(z.string(), z.unknown()).parse(payload["user_settings"]);
            return build({user_settings: {...user_settings, ...fields}}).user_settings;
        };
        expect(
            settings({web_home_view: "recent_topics", demote_inactive_streams: 2}),
        ).toMatchObject({web_home_view: "recent_topics", demote_inactive_streams: "always"});
        // From feature level 454.
        expect(settings({web_home_view: "recent"})).toMatchObject({
            web_home_view: "recent_topics",
        });
        expect(settings({web_home_view: "all_messages", demote_inactive_streams: 3})).toMatchObject(
            {web_home_view: "all_messages", demote_inactive_streams: "never"},
        );
        expect(settings({web_home_view: "drafts", demote_inactive_streams: 9})).toMatchObject({
            web_home_view: "inbox",
            demote_inactive_streams: "automatic",
        });
        // Before feature level 411.
        expect(settings({web_left_sidebar_show_channel_folders: undefined})).toMatchObject({
            web_left_sidebar_show_channel_folders: false,
        });
        // Before feature level 398.
        expect(settings({web_left_sidebar_unreads_count_summary: undefined})).toMatchObject({
            web_left_sidebar_unreads_count_summary: true,
        });
    });

    it("takes the scheduled messages, with direct message recipients sorted", () => {
        const state = build({
            scheduled_messages: [
                {
                    scheduled_message_id: 70,
                    type: "stream",
                    to: 9,
                    topic: "lunch",
                    content: "Later",
                    rendered_content: "<p>Later</p>",
                    scheduled_delivery_timestamp: 1_764_600_000,
                    failed: false,
                },
                {
                    scheduled_message_id: 71,
                    type: "private",
                    to: [12, 8],
                    content: "Psst",
                    rendered_content: "<p>Psst</p>",
                    scheduled_delivery_timestamp: 1_764_700_000,
                    failed: true,
                },
            ],
        });
        expect(state.scheduled_messages).toEqual({
            70: {
                scheduled_message_id: 70,
                type: "stream",
                stream_id: 9,
                topic: "lunch",
                content: "Later",
                rendered_content: "<p>Later</p>",
                scheduled_delivery_timestamp: 1_764_600_000,
                failed: false,
            },
            71: {
                scheduled_message_id: 71,
                type: "private",
                user_ids: [8, 12],
                content: "Psst",
                rendered_content: "<p>Psst</p>",
                scheduled_delivery_timestamp: 1_764_700_000,
                failed: true,
            },
        });
    });

    it("takes the reminders, and none before feature level 399", () => {
        const reminder = {
            reminder_id: 17,
            type: "private",
            to: [11],
            content: "You requested a reminder for the following message.",
            rendered_content: "<p>You requested a reminder for the following message.</p>",
            scheduled_delivery_timestamp: 1_764_600_000,
            failed: false,
            reminder_target_message_id: 42,
        };
        expect(build({reminders: [reminder]}).reminders).toEqual({
            17: {
                reminder_id: 17,
                content: "You requested a reminder for the following message.",
                rendered_content: "<p>You requested a reminder for the following message.</p>",
                scheduled_delivery_timestamp: 1_764_600_000,
                failed: false,
                reminder_target_message_id: 42,
            },
        });
        const old = build({
            zulip_feature_level: 398,
            reminders: undefined,
            max_reminder_note_length: undefined,
        });
        expect(old.reminders).toEqual({});
        expect(old.realm.max_reminder_note_length).toBeUndefined();
    });

    it("takes the starred messages, loaded or not", () => {
        const state = build();
        expect(state.starred_message_ids).toEqual({30: true, 33: true});
        expect(state.starred_message_count).toBe(2);
    });

    it("takes the unread settings, with defaults for unknown values", () => {
        const settings = (fields: Record<string, unknown>): Record<string, unknown> => {
            const payload = register_payload();
            const user_settings = z.record(z.string(), z.unknown()).parse(payload["user_settings"]);
            return build({user_settings: {...user_settings, ...fields}}).user_settings;
        };
        expect(
            settings({
                web_mark_read_on_scroll_policy: 2,
                web_stream_unreads_count_display_policy: 3,
                web_channel_default_view: 4,
                desktop_icon_count_display: 3,
            }),
        ).toMatchObject({
            web_mark_read_on_scroll_policy: "conversation_only",
            web_stream_unreads_count_display_policy: "no_channels",
            web_channel_default_view: "top_unread_topic",
            desktop_icon_count_display: "dm_mention",
        });
        expect(
            settings({
                web_mark_read_on_scroll_policy: 9,
                web_stream_unreads_count_display_policy: 9,
                web_channel_default_view: 9,
                desktop_icon_count_display: 9,
            }),
        ).toMatchObject({
            web_mark_read_on_scroll_policy: "always",
            web_stream_unreads_count_display_policy: "unmuted_channels",
            web_channel_default_view: "top_topic",
            desktop_icon_count_display: "all_messages",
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
            9: {
                dinner: {topic_name: "Dinner", last_updated: 1, visibility_policy: "muted"},
                lunch: {topic_name: "lunch", last_updated: 1, visibility_policy: "unmuted"},
            },
            10: {plays: {topic_name: "plays", last_updated: 1, visibility_policy: "followed"}},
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
            is_newly_subscribed: false,
            folder_id: null,
            is_recently_active: true,
            topics_policy: "inherit",
            default_code_block_language: "",
            subscriber_count: 10,
            can_subscribe_group: 9,
            can_add_subscribers_group: 9,
            can_administer_channel_group: 9,
            can_move_messages_out_of_channel_group: 9,
            can_move_messages_within_channel_group: 9,
            can_delete_any_message_group: 9,
            can_delete_own_message_group: 9,
            can_send_message_group: 15,
            can_remove_subscribers_group: 11,
            can_resolve_topics_group: 9,
            can_create_topic_group: {direct_members: [], direct_subgroups: []},
            history_public_to_subscribers: true,
            date_created: 1_764_000_000,
            creator_id: null,
            message_retention_days: null,
            stream_weekly_traffic: null,
            default_push_notifications: undefined,
            is_archived: false,
            desktop_notifications: null,
            audible_notifications: null,
            push_notifications: null,
            email_notifications: null,
            wildcard_mentions_notify: null,
        });
    });

    it("takes each channel's notification settings", () => {
        const state = build({
            subscriptions: [
                {
                    ...server_subscription(9, "Denmark", "#76ce90"),
                    desktop_notifications: true,
                    audible_notifications: false,
                    wildcard_mentions_notify: true,
                },
            ],
        });
        expect(state.channels[9]).toMatchObject({
            desktop_notifications: true,
            audible_notifications: false,
            wildcard_mentions_notify: true,
        });
    });

    it("gives no one the channel-level message permissions servers do not send", () => {
        const nobody = {direct_members: [], direct_subgroups: []};
        const state = build({
            subscriptions: [
                {
                    ...server_subscription(9, "Denmark", "#76ce90"),
                    can_move_messages_out_of_channel_group: undefined,
                    can_move_messages_within_channel_group: undefined,
                    can_delete_any_message_group: undefined,
                    can_delete_own_message_group: undefined,
                    can_resolve_topics_group: undefined,
                },
            ],
        });
        expect(state.channels[9]).toMatchObject({
            can_administer_channel_group: 9,
            can_move_messages_out_of_channel_group: nobody,
            can_move_messages_within_channel_group: nobody,
            can_delete_any_message_group: nobody,
            can_delete_own_message_group: nobody,
            can_resolve_topics_group: nobody,
        });
    });

    it("leaves who may resolve topics unknown on servers before feature level 367", () => {
        const state = build({realm_can_resolve_topics_group: undefined});
        expect(state.realm.realm_can_resolve_topics_group).toBeUndefined();
    });

    it("keeps the channels the user is not subscribed to", () => {
        const {color, is_muted, pin_to_top, ...never_subscribed} = server_subscription(
            12,
            "Rome",
            "",
        );
        const state = build({
            unsubscribed: [server_subscription(11, "Scotland", "#e79ab5")],
            never_subscribed: [{...never_subscribed, subscriber_count: undefined}],
        });
        expect(Object.keys(state.channels)).toEqual(["9", "10"]);
        expect(Object.keys(state.unsubscribed_channels)).toEqual(["11", "12"]);
        expect(state.unsubscribed_channels[12]).toMatchObject({name: "Rome"});
        // Servers before feature level 394 send no count.
        expect(state.unsubscribed_channels[12]?.subscriber_count).toBeUndefined();
        expect(state.unsubscribed_channels[11]).toEqual({
            stream_id: 11,
            name: "Scotland",
            description: "",
            rendered_description: "",
            invite_only: false,
            is_web_public: false,
            folder_id: null,
            is_recently_active: true,
            topics_policy: "inherit",
            default_code_block_language: "",
            subscriber_count: 10,
            can_subscribe_group: 9,
            can_add_subscribers_group: 9,
            can_administer_channel_group: 9,
            can_move_messages_out_of_channel_group: 9,
            can_move_messages_within_channel_group: 9,
            can_delete_any_message_group: 9,
            can_delete_own_message_group: 9,
            can_send_message_group: 15,
            can_remove_subscribers_group: 11,
            can_resolve_topics_group: 9,
            can_create_topic_group: {direct_members: [], direct_subgroups: []},
            history_public_to_subscribers: true,
            date_created: 1_764_000_000,
            creator_id: null,
            message_retention_days: null,
            stream_weekly_traffic: null,
            default_push_notifications: undefined,
            is_archived: false,
        });
    });

    it("keeps archived channels apart, with their subscriptions", () => {
        const {color, is_muted, pin_to_top, ...never_subscribed} = server_subscription(
            12,
            "Rome",
            "",
        );
        const state = build({
            subscriptions: [
                {...server_subscription(9, "Denmark", "#76ce90"), is_archived: true},
                server_subscription(10, "Verona", "#c2726a"),
            ],
            never_subscribed: [{...never_subscribed, is_archived: true}],
        });
        expect(Object.keys(state.channels)).toEqual(["10"]);
        expect(state.topics[9]).toBeUndefined();
        expect(state.unsubscribed_channels[12]).toBeUndefined();
        expect(state.archived_channels[9]).toMatchObject({
            name: "Denmark",
            color: "#76ce90",
            is_archived: true,
        });
        expect(state.archived_channels[12]).toMatchObject({name: "Rome", is_archived: true});
        expect(state.archived_channels[12]).not.toHaveProperty("color");
    });

    it("takes channel folders and each channel's folder", () => {
        const folder = {
            name: "Engineering",
            description: "",
            rendered_description: "",
            creator_id: 11,
            date_created: 1_764_000_000,
            is_archived: false,
        };
        const state = build({
            channel_folders: [
                {...folder, id: 1, order: 2},
                {...folder, id: 2, name: "Old", is_archived: true, order: 1},
            ],
            subscriptions: [
                {...server_subscription(9, "Denmark", "#76ce90"), folder_id: 1},
                server_subscription(10, "Verona", "#c2726a"),
            ],
        });
        expect(state.channel_folders).toEqual({
            1: make_channel_folder({id: 1, name: "Engineering", order: 2}),
            2: make_channel_folder({id: 2, name: "Old", order: 1, is_archived: true}),
        });
        expect(state.channels[9]?.folder_id).toBe(1);
        expect(state.channels[10]?.folder_id).toBeNull();
    });

    it("orders folders by id, and has none, on older servers", () => {
        const state = build({
            channel_folders: [
                {
                    id: 3,
                    name: "A",
                    description: "",
                    rendered_description: "",
                    creator_id: null,
                    date_created: null,
                    is_archived: false,
                },
            ],
        });
        expect(state.channel_folders[3]?.order).toBe(3);
        expect(build({channel_folders: undefined}).channel_folders).toEqual({});
        const old = build({
            subscriptions: [
                {...server_subscription(9, "Denmark", "#76ce90"), folder_id: undefined},
            ],
        });
        expect(old.channels[9]?.folder_id).toBeNull();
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
        // A group's conversation leaves out the current user.
        expect(state.unread_direct_messages).toEqual({31: "8", 35: "8", 36: "8,12"});
        expect(state.unread_direct_message_counts).toEqual({"8": 2, "8,12": 1});
        expect(state.unread_mention_ids).toEqual({34: true});
        expect(state.unread_mention_count).toBe(1);
    });

    it("takes the starred messages", () => {
        const state = build();
        expect(state.starred_message_ids).toEqual({30: true, 33: true});
        expect(state.starred_message_count).toBe(2);
    });

    it("names the current user's conversation with themselves by their id", () => {
        const state = build({
            unread_msgs: {
                pms: [
                    {other_user_id: 11, unread_message_ids: [5]},
                    {other_user_id: 8, unread_message_ids: []},
                ],
                streams: [],
                huddles: [],
                mentions: [],
                old_unreads_missing: false,
            },
        });
        expect(state.unread_direct_message_counts).toEqual({"11": 1});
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

describe("web_home_view_code", () => {
    it("names Recent conversations as the server does", () => {
        expect(web_home_view_code("recent_topics", 454)).toBe("recent");
        expect(web_home_view_code("recent_topics", 453)).toBe("recent_topics");
        expect(web_home_view_code("inbox", 454)).toBe("inbox");
        expect(web_home_view_code("all_messages", 300)).toBe("all_messages");
    });
});
