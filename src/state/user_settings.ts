// The current user's settings that the client uses, as the API sends
// them, with names for the settings that are codes. The codes are
// those of zulip/zulip's web/src/settings_config.ts (Apache-2.0).

import * as z from "zod/mini";

import type {
    DesktopIconCountDisplay,
    MarkReadOnScrollPolicy,
    StreamUnreadsCountDisplayPolicy,
    UserListStyle,
    WebChannelDefaultView,
    WebHomeView,
} from "./types.ts";

type CodeNames<T extends string> = ReadonlyMap<number, T>;

const demote_inactive_streams_names: CodeNames<"automatic" | "always" | "never"> = new Map([
    [1, "automatic"],
    [2, "always"],
    [3, "never"],
]);

const mark_read_on_scroll_policy_names: CodeNames<MarkReadOnScrollPolicy> = new Map([
    [1, "always"],
    [2, "conversation_only"],
    [3, "never"],
]);

export const stream_unreads_count_display_policy_names: CodeNames<StreamUnreadsCountDisplayPolicy> =
    new Map([
        [1, "all_channels"],
        [2, "unmuted_channels"],
        [3, "no_channels"],
    ]);

const desktop_icon_count_display_names: CodeNames<DesktopIconCountDisplay> = new Map([
    [1, "all_messages"],
    [2, "dm_mention_followed_topic"],
    [3, "dm_mention"],
    [4, "none"],
]);

export const user_list_style_names: CodeNames<UserListStyle> = new Map([
    [1, "compact"],
    [2, "with_status"],
    [3, "with_avatar"],
]);

export const web_channel_default_view_names: CodeNames<WebChannelDefaultView> = new Map([
    [1, "top_topic"],
    [2, "channel_feed"],
    [3, "list_of_topics"],
    [4, "top_unread_topic"],
]);

// The code that PATCH /settings takes for a name.
export function code_of<T extends string>(names: CodeNames<T>, name: T): number {
    for (const [code, each] of names) {
        if (each === name) {
            return code;
        }
    }
    /* v8 ignore next -- @preserve Each map has every name of its type. */
    throw new Error(`Unknown setting value: ${name}`);
}

// A setting that is a code. A code that a newer server added gives
// the server's default.
function named_code<T extends string>(
    names: CodeNames<T>,
    default_name: T,
): z.ZodMiniType<T, number> {
    return z.pipe(
        z.number(),
        z.transform((code) => names.get(code) ?? default_name),
    );
}

// Before feature level 454, Recent conversations was "recent_topics",
// and from it "recent". The default is the inbox.
function convert_web_home_view(value: string): WebHomeView {
    switch (value) {
        case "recent":
        case "recent_topics":
            return "recent_topics";
        case "all_messages":
            return value;
    }
    return "inbox";
}

// The value to send for a home view, as convert_web_home_view reads
// it.
export function web_home_view_code(view: WebHomeView, zulip_feature_level: number): string {
    return view === "recent_topics" && zulip_feature_level >= 454 ? "recent" : view;
}

export const user_settings_schema = z.object({
    // Whether Enter sends a message, rather than Ctrl+Enter.
    enter_sends: z.boolean(),
    // Whether times show as 14:30 rather than 2:30 PM.
    twenty_four_hour_time: z.boolean(),
    // Whether the user shares their presence; if not, they see
    // themselves as offline.
    presence_enabled: z.boolean(),
    // Whether the app fills a wide window, rather than keeping to a
    // centered width.
    fluid_layout_width: z.boolean(),
    // Whether others see when the user types to them.
    send_private_typing_notifications: z.boolean(),
    send_stream_typing_notifications: z.boolean(),
    // Whether the user sees when others type to them; the server
    // sends typing events only then.
    receives_typing_notifications: z.boolean(),
    // How to show emoji, such as "google" or "text". The client shows
    // Unicode emoji with the system's emoji font, unless "text" asks
    // for their names, as zulip-flutter does.
    emojiset: z.string(),
    // Whether the left sidebar shows the number of starred messages.
    starred_message_counts: z.boolean(),
    // The view that the logo and an empty hash open, which the left
    // sidebar gives the combined unread count.
    web_home_view: z.pipe(z.string(), z.transform(convert_web_home_view)),
    // Whether to move channels without recent messages to the bottom
    // of the left sidebar: always, never, or automatically once the
    // user has many channels.
    demote_inactive_streams: named_code(demote_inactive_streams_names, "automatic"),
    // Whether the left sidebar groups channels by channel folder.
    // From feature level 411; before, the web app had no folders
    // there.
    web_left_sidebar_show_channel_folders: z._default(z.boolean(), false),
    // Whether the left sidebar's home view shows the combined unread
    // count. From feature level 398; before, the web app always
    // showed it.
    web_left_sidebar_unreads_count_summary: z._default(z.boolean(), true),
    // Whether emoticons such as :) in the user's messages become
    // emoji.
    translate_emoticons: z.boolean(),
    // Whether a message with few reactions names who reacted in its
    // reaction pills, rather than counting them.
    display_emoji_reaction_users: z.boolean(),
    // Whether Esc, with nothing else to close, goes to the home view.
    web_escape_navigates_to_home_view: z.boolean(),
    // Whether a right-click on a message opens its message actions
    // menu, instead of the browser's menu. From feature level 526.
    web_right_click_opens_message_actions_menu: z._default(z.boolean(), false),
    // Whether direct messages, mentions and alert words notify on
    // the desktop, and play a sound; see message_notifications.ts.
    enable_desktop_notifications: z.boolean(),
    enable_sounds: z.boolean(),
    // What channels notify of that have no setting of their own; see
    // generalize_stream_notification_setting.
    enable_stream_desktop_notifications: z.boolean(),
    enable_stream_audible_notifications: z.boolean(),
    enable_stream_push_notifications: z.boolean(),
    enable_stream_email_notifications: z.boolean(),
    wildcard_mentions_notify: z.boolean(),
    // Whether every message in a followed topic notifies, and
    // whether wildcard mentions in one do.
    enable_followed_topic_desktop_notifications: z.boolean(),
    enable_followed_topic_audible_notifications: z.boolean(),
    enable_followed_topic_wildcard_mentions_notify: z.boolean(),
    // Whether a direct message's notification shows its content,
    // rather than only who sent it.
    pm_content_in_desktop_notifications: z.boolean(),
    // The notification sound's name, such as "zulip", or "none".
    notification_sound: z.string(),
    // Whether drafts are synced to the server, and so to the user's
    // other clients.
    enable_drafts_synchronization: z.boolean(),
    // When scrolling marks messages as read: in every view, only in
    // the view of one conversation, or never.
    web_mark_read_on_scroll_policy: named_code(mark_read_on_scroll_policy_names, "always"),
    // Which channels in the left sidebar show their unread count as
    // a number, rather than a dot.
    web_stream_unreads_count_display_policy: named_code(
        stream_unreads_count_display_policy_names,
        "unmuted_channels",
    ),
    // Which unread messages the browser tab's title counts.
    desktop_icon_count_display: named_code(desktop_icon_count_display_names, "all_messages"),
    // How the right sidebar lists users: names only, names with
    // their status text, or with avatars too.
    user_list_style: named_code(user_list_style_names, "with_avatar"),
    // What clicking a channel opens in the web app, which decides
    // whether its menu offers "Go to channel feed".
    web_channel_default_view: named_code(web_channel_default_view_names, "top_topic"),
    // Whether sending a message outside the current conversation
    // moves to the message's conversation.
    web_navigate_to_sent_message: z.boolean(),
    // The UI's language, as a Zulip language code such as "de" or
    // "zh-hans".
    default_language: z.string(),
});
export type UserSettings = z.infer<typeof user_settings_schema>;

// The new value of the setting, by its name; empty for a setting that
// the client does not use, or a value of the wrong type.
export function parse_user_setting(property: string, value: unknown): Partial<UserSettings> {
    const schemas: Record<string, z.ZodMiniType> = user_settings_schema.shape;
    const parsed = schemas[property]?.safeParse(value);
    return parsed?.success === true ? {[property]: parsed.data} : {};
}
