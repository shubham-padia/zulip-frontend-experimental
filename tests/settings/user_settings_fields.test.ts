import {describe, expect, it} from "vitest";
import * as z from "zod/mini";

import {notification_sound_url} from "../../src/notifications/notification_sound.ts";
import {
    automatically_follow_or_unmute_topics_policy_options,
    channel_has_custom_notifications,
    channel_notification_overrides,
    channel_receives_notifications,
    demote_inactive_streams_options,
    desktop_icon_count_display_options,
    disables_all_pm_mention_notifications,
    email_address_visibility_options,
    email_notifications_batching_period_options,
    is_offered_batching_period,
    line_height_display_value,
    next_information_density_value,
    notification_rows,
    option_for_select_value,
    parse_batching_period_minutes,
    read_source_setting,
    realm_name_in_email_notifications_policy_options,
    resolved_topic_notice_auto_read_policy_options,
    settings_object,
    twenty_four_hour_time_options,
    user_list_style_options,
    web_animate_image_previews_options,
    web_channel_default_view_options,
    web_home_view_options,
    web_mark_read_on_scroll_policy_options,
    web_stream_unreads_count_display_policy_options,
} from "../../src/settings/user_settings_fields.ts";

describe("settings sources", () => {
    const data = {
        user_settings: {emojiset: "google", enter_sends: true},
        realm_user_settings_defaults: {emojiset: "text"},
    };

    it("reads the user's settings or the organization's defaults", () => {
        expect(settings_object(data, "user")).toBe(data.user_settings);
        expect(settings_object(data, "realm_default")).toBe(data.realm_user_settings_defaults);
        expect(settings_object({user_settings: [1]}, "user")).toEqual({});
        expect(settings_object({}, "realm_default")).toEqual({});
    });

    it("reads a setting through its schema", () => {
        expect(read_source_setting(data, "user", "emojiset", z.string())).toBe("google");
        expect(read_source_setting(data, "realm_default", "emojiset", z.string())).toBe("text");
        expect(read_source_setting(data, "user", "enter_sends", z.string())).toBeUndefined();
        expect(read_source_setting(data, "user", "missing", z.boolean())).toBeUndefined();
    });
});

describe("select options", () => {
    it("offers the web app's options for each setting", () => {
        const values = (options: {value: unknown}[]): unknown[] =>
            options.map((option) => option.value);
        expect(values(twenty_four_hour_time_options())).toEqual([false, true]);
        expect(values(demote_inactive_streams_options())).toEqual([1, 2, 3]);
        expect(values(web_mark_read_on_scroll_policy_options())).toEqual([1, 2, 3]);
        expect(values(web_channel_default_view_options())).toEqual([1, 4, 3, 2]);
        expect(values(user_list_style_options())).toEqual([1, 2, 3]);
        expect(values(web_animate_image_previews_options())).toEqual([
            "always",
            "on_hover",
            "never",
        ]);
        expect(values(resolved_topic_notice_auto_read_policy_options())).toEqual([
            "always",
            "except_followed",
            "never",
        ]);
        expect(values(web_stream_unreads_count_display_policy_options())).toEqual([1, 2, 3]);
        expect(values(web_home_view_options())).toEqual(["inbox", "recent", "all_messages"]);
        expect(values(email_address_visibility_options())).toEqual([1, 2, 5, 3, 4]);
        expect(values(automatically_follow_or_unmute_topics_policy_options())).toEqual([
            1, 2, 3, 4,
        ]);
        expect(values(realm_name_in_email_notifications_policy_options())).toEqual([1, 2, 3]);
        expect(values(desktop_icon_count_display_options())).toEqual([1, 2, 3, 4]);
    });

    it("finds the option a select value names, with its own type", () => {
        const options = twenty_four_hour_time_options();
        expect(option_for_select_value(options, "true")?.value).toBe(true);
        expect(option_for_select_value(desktop_icon_count_display_options(), "2")?.value).toBe(2);
        expect(option_for_select_value(options, "maybe")).toBeUndefined();
    });
});

describe("information density", () => {
    it("steps the font size by one pixel, within its limits", () => {
        expect(next_information_density_value("web_font_size_px", 16, "increase")).toBe(17);
        expect(next_information_density_value("web_font_size_px", 16, "decrease")).toBe(15);
        expect(next_information_density_value("web_font_size_px", 25, "decrease")).toBe(20);
        expect(next_information_density_value("web_font_size_px", 8, "increase")).toBe(12);
    });

    it("steps the line spacing to the next offered value", () => {
        expect(next_information_density_value("web_line_height_percent", 140, "increase")).toBe(
            149,
        );
        expect(next_information_density_value("web_line_height_percent", 135, "increase")).toBe(
            140,
        );
        expect(next_information_density_value("web_line_height_percent", 135, "decrease")).toBe(
            131,
        );
        expect(next_information_density_value("web_line_height_percent", 157, "increase")).toBe(
            158,
        );
        expect(next_information_density_value("web_line_height_percent", 123, "decrease")).toBe(
            122,
        );
    });

    it("goes no further at or past a limit", () => {
        expect(next_information_density_value("web_font_size_px", 20, "increase")).toBe(20);
        expect(next_information_density_value("web_font_size_px", 25, "increase")).toBe(25);
        expect(next_information_density_value("web_line_height_percent", 158, "increase")).toBe(
            158,
        );
        expect(next_information_density_value("web_line_height_percent", 170, "increase")).toBe(
            170,
        );
        expect(next_information_density_value("web_line_height_percent", 100, "decrease")).toBe(
            100,
        );
    });

    it("shows the line spacing as steps from the default", () => {
        expect(line_height_display_value(140)).toBe("0");
        expect(line_height_display_value(149)).toBe("+1");
        expect(line_height_display_value(122)).toBe("-2");
        expect(line_height_display_value(144.5)).toBe("+0.5");
    });
});

describe("email batching period", () => {
    it("offers the web app's delays", () => {
        expect(email_notifications_batching_period_options()[0]).toEqual({
            value: 120,
            label: "2 minutes",
        });
        expect(is_offered_batching_period(600)).toBe(true);
        expect(is_offered_batching_period(180)).toBe(false);
    });

    it("parses a custom delay in minutes", () => {
        expect(parse_batching_period_minutes(" 3 ")).toBe(180);
        expect(parse_batching_period_minutes("1.55")).toBe(96);
        expect(parse_batching_period_minutes("")).toBeUndefined();
        expect(parse_batching_period_minutes("soon")).toBeUndefined();
        expect(parse_batching_period_minutes("0")).toBeUndefined();
        expect(parse_batching_period_minutes("-2")).toBeUndefined();
    });
});

describe("notification triggers", () => {
    it("has a row for channels, DMs and mentions, and followed topics", () => {
        expect(notification_rows.map((row) => row.label())).toEqual([
            "Channels",
            "DMs, mentions, and alerts",
            "Followed topics",
        ]);
        expect(notification_rows[1]!.settings.at(-1)).toBeUndefined();
    });

    it("asks before the last DM and mention notification is turned off", () => {
        const on = new Set(["enable_sounds", "enable_offline_push_notifications"]);
        const is_on = (setting: string): boolean => on.has(setting);
        expect(disables_all_pm_mention_notifications("enable_sounds", false, is_on, true)).toBe(
            false,
        );
        expect(disables_all_pm_mention_notifications("enable_sounds", false, is_on, false)).toBe(
            true,
        );
        expect(disables_all_pm_mention_notifications("enable_sounds", true, is_on, false)).toBe(
            false,
        );
        expect(
            disables_all_pm_mention_notifications(
                "enable_stream_audible_notifications",
                false,
                is_on,
                false,
            ),
        ).toBe(false);
        expect(
            disables_all_pm_mention_notifications(
                "enable_desktop_notifications",
                false,
                is_on,
                false,
            ),
        ).toBe(false);
    });
});

describe("channel notification settings", () => {
    const user_settings: Record<string, boolean> = {
        enable_stream_desktop_notifications: true,
        enable_stream_audible_notifications: false,
    };
    const user_setting = (name: string): boolean => user_settings[name] ?? false;

    it("reads each subscription's own settings", () => {
        expect(channel_notification_overrides({})).toEqual({});
        expect(
            channel_notification_overrides({
                subscriptions: [
                    {stream_id: 9, name: "Denmark", desktop_notifications: null},
                    {stream_id: 10, push_notifications: true},
                    {name: "no id"},
                ],
            }),
        ).toEqual({9: {desktop_notifications: null}, 10: {push_notifications: true}});
    });

    it("falls back to the user's setting where the channel has none", () => {
        expect(
            channel_receives_notifications(undefined, "desktop_notifications", user_setting),
        ).toBe(true);
        expect(
            channel_receives_notifications(
                {desktop_notifications: false},
                "desktop_notifications",
                user_setting,
            ),
        ).toBe(false);
        expect(
            channel_receives_notifications(
                {audible_notifications: null},
                "audible_notifications",
                user_setting,
            ),
        ).toBe(false);
    });

    it("finds channels whose settings differ from the user's", () => {
        expect(channel_has_custom_notifications(undefined, user_setting)).toBe(false);
        expect(channel_has_custom_notifications({desktop_notifications: true}, user_setting)).toBe(
            false,
        );
        expect(channel_has_custom_notifications({email_notifications: true}, user_setting)).toBe(
            true,
        );
    });
});

describe("notification sounds", () => {
    it("plays the format the browser can", () => {
        expect(notification_sound_url("ding", "ogg")).toBe(
            "/static/audio/notification_sounds/ding.ogg",
        );
        expect(notification_sound_url("a b", "mp3")).toBe(
            "/static/audio/notification_sounds/a%20b.mp3",
        );
    });
});
