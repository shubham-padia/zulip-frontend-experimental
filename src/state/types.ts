// The client's view of the server state, after validation. The
// fields follow the API's names (https://zulip.com/api/), so code can
// be compared with the Zulip web app. "Channel" is the user-facing
// name for what the API calls a stream.

import type {NewChannel, SubscriptionProperty} from "../api/channels.ts";
import type {Invitation} from "../api/invites.ts";
import type {DetachedUpload, MessageHistoryEntry, MessageLocation} from "../api/messages.ts";
import type {NavigationView} from "../api/navigation_views.ts";
import type {RegisterResponse} from "../api/register.ts";
import type {Submessage} from "../api/server_message.ts";
import type {PageParams} from "../api/server_page.ts";
import type {TypingRecipient} from "../api/typing.ts";
import type {MembershipChange, NewUserGroup, UserGroupChange} from "../api/user_groups.ts";
import type {UserChange} from "../api/user_profile.ts";
import type {UserStatusUpdate} from "../api/users.ts";
import type {Narrow} from "../narrow_url.ts";
import type {SettingsData} from "../settings/settings_data.ts";

export type User = {
    user_id: number;
    full_name: string;
    email: string;
    avatar_url: string | null;
    // Goes up with each new avatar.
    avatar_version: number;
    is_bot: boolean;
    is_active: boolean;
    is_guest: boolean;
    // The user's role in the organization: 100 owner, 200
    // administrator, 300 moderator, 400 member or 600 guest.
    role: number;
    // The real email, where the current user may see it.
    delivery_email: string | null;
    // For bots: 1 generic, 2 incoming webhook, 3 outgoing webhook or
    // 4 embedded; null for humans.
    bot_type: number | null;
    // The bot's owner; null for humans and bots without one, such as
    // system bots.
    bot_owner_id: number | null;
    // An IANA time zone name, or "" if unknown.
    timezone: string;
    // Values of custom profile fields, by field id.
    profile_data: Record<number, ProfileData>;
    // When the user joined, or the bot was created, as an ISO 8601
    // time; "" if unknown.
    date_joined: string;
    // A bot of the server, such as Notification Bot.
    is_system_bot: boolean;
    // An account created by an import, which its owner has not
    // claimed yet. Always false before feature level 433.
    is_imported_stub: boolean;
    // A deactivated user whose data was removed for good. Always
    // false before feature level 490.
    is_deleted: boolean;
};

// A user's value of a custom profile field.
export type ProfileData = {
    value: string;
    // The server's HTML of a text field's Markdown, or null.
    rendered_value: string | null;
};

// A custom profile field of the organization, as the API sends it.
export type CustomProfileField = {
    id: number;
    // 1 short text, 2 long text, 3 list of options, 4 date, 5 link,
    // 6 users, 7 external account, 8 pronouns.
    type: number;
    order: number;
    name: string;
    // For a list of options, a JSON object of the options by id.
    field_data: string;
    // Whether the user card shows it.
    display_in_profile_summary: boolean;
    required: boolean;
};

// A user's presence, as the server last sent it.
export type UserPresence = {
    // When one of the user's clients was last active, and last idle,
    // in seconds since the epoch.
    active_timestamp: number | undefined;
    idle_timestamp: number | undefined;
    // The server's time when it sent these, from which their age is
    // measured.
    server_timestamp: number;
};

// A channel as every user who can see it sees it, subscribed or not.
export type ChannelInfo = {
    stream_id: number;
    name: string;
    description: string;
    // Server-rendered HTML of the description.
    rendered_description: string;
    invite_only: boolean;
    is_web_public: boolean;
    // The channel folder the channel is in, if any.
    folder_id: number | null;
    // Whether the channel had messages recently, for hiding inactive
    // channels.
    is_recently_active: boolean;
    // Whether the channel allows messages in the empty topic
    // ("general chat"); "inherit" follows realm_topics_policy.
    topics_policy: ChannelTopicsPolicy;
    // The language of code blocks that name none, or "" to follow
    // realm_default_code_block_language.
    default_code_block_language: string;
    // The number of subscribers, kept current by peer events, or
    // undefined from servers before feature level 394.
    subscriber_count: number | undefined;
    // Who may subscribe themselves, and who may subscribe anyone.
    can_subscribe_group: GroupSettingValue;
    can_add_subscribers_group: GroupSettingValue;
    // Who may unsubscribe others.
    can_remove_subscribers_group: GroupSettingValue;
    // Who may administer the channel, move its messages and delete
    // them, in addition to whom the realm's settings allow. Servers
    // without a setting give no one this channel-level permission.
    can_administer_channel_group: GroupSettingValue;
    can_move_messages_out_of_channel_group: GroupSettingValue;
    can_move_messages_within_channel_group: GroupSettingValue;
    can_delete_any_message_group: GroupSettingValue;
    can_delete_own_message_group: GroupSettingValue;
    // Who may resolve topics in the channel, in addition to whom the
    // realm's setting allows.
    can_resolve_topics_group: GroupSettingValue;
    // Who may post, remove subscribers and start new topics. Servers
    // before feature level 441 have no setting for starting topics,
    // which is then nobody here; see
    // server_supported_permission_settings.
    can_send_message_group: GroupSettingValue;
    can_create_topic_group: GroupSettingValue;
    // Whether subscribers see the messages sent before they joined.
    history_public_to_subscribers: boolean;
    // When the channel was created, in seconds since the epoch, and
    // by whom, if known.
    date_created: number;
    creator_id: number | null;
    // How many days messages are kept: null follows the
    // organization's setting, and -1 keeps them forever.
    message_retention_days: number | null;
    // The average number of messages a week, or null for a channel
    // too new to say.
    stream_weekly_traffic: number | null;
    // Whether subscribers get mobile notifications by default, from
    // feature level 507.
    default_push_notifications: boolean | undefined;
    is_archived: boolean;
};

// The current user's notification settings for a channel. Null
// follows their global setting for channels.
export type ChannelNotificationSettings = {
    desktop_notifications: boolean | null;
    audible_notifications: boolean | null;
    push_notifications: boolean | null;
    email_notifications: boolean | null;
    wildcard_mentions_notify: boolean | null;
};

// A channel the current user is subscribed to, with their own
// settings for it.
export type Channel = ChannelInfo &
    ChannelNotificationSettings & {
        // A CSS color, such as "#76ce90".
        color: string;
        is_muted: boolean;
        pin_to_top: boolean;
        // Whether the user subscribed since the client loaded, so
        // that a quiet channel does not hide as soon as they do.
        is_newly_subscribed: boolean;
    };

// A folder of channels, which the organization's administrators
// set up.
export type ChannelFolder = {
    id: number;
    name: string;
    // Folders are shown by ascending order.
    order: number;
    is_archived: boolean;
};

// The subscribers of a channel the client fetched them for.
export type ChannelSubscribers = {
    status: "loading" | "loaded" | "failed";
    // true for subscribers. While loading, false for users who
    // unsubscribed since the request started.
    subscribed: Record<number, boolean>;
};

export type ChannelTopicsPolicy =
    "inherit" | "allow_empty_topic" | "disable_empty_topic" | "empty_topic_only";

// The emoji of a user's status.
export type StatusEmoji = Omit<Reaction, "user_id">;

export type Reaction = {
    emoji_name: string;
    emoji_code: string;
    reaction_type: "unicode_emoji" | "realm_emoji" | "zulip_extra_emoji";
    user_id: number;
};

// The parts of a message that its Markdown renders to.
export type RenderedMessageContent = Pick<
    MessageBase,
    | "content"
    | "is_me_message"
    | "is_mentioned"
    | "is_stream_wildcard_mentioned"
    | "is_topic_wildcard_mentioned"
>;

type MessageBase = {
    id: number;
    sender_id: number;
    sender_full_name: string;
    sender_email: string;
    avatar_url: string | null;
    // Seconds since the epoch.
    timestamp: number;
    // Server-rendered HTML; the only HTML the client inserts raw.
    content: string;
    reactions: Reaction[];
    // The data of a widget, such as a poll, oldest first.
    submessages: Submessage[];
    // From the message's flags.
    is_read: boolean;
    is_starred: boolean;
    // From feature level 510: the user hid the message's link
    // previews.
    hide_link_previews: boolean;
    // Whether the user collapsed the message to a single line.
    is_collapsed: boolean;
    // Mentioned in any way: personally, by a user group, or by a
    // wildcard such as @**all** or @**topic**.
    is_mentioned: boolean;
    // From the stream_wildcard_mentioned flag: @**all**,
    // @**everyone** or @**channel**.
    is_stream_wildcard_mentioned: boolean;
    // From the topic_wildcard_mentioned flag: @**topic**.
    is_topic_wildcard_mentioned: boolean;
    // From the mentioned flag: mentioned personally or by a user
    // group, which notifies even in muted conversations.
    is_mentioned_directly: boolean;
    // From the has_alert_word flag: the content has one of the
    // user's alert words.
    has_alert_word: boolean;
    // A "/me" message, whose content starts with "/me ".
    is_me_message: boolean;
    // A message sent from this client that the server has not
    // confirmed yet. Its id is a local id, not a server id.
    is_local_echo: boolean;
    // Whether sending the local echo failed.
    failed_request?: boolean;
    // A content edit shown before the server confirmed it, as the web
    // app's local_edit_timestamp: what the message showed before, to
    // show again if the edit fails.
    pending_edit?: RenderedMessageContent;
    // Seconds since the epoch, when the content was last edited.
    // Before feature level 365, also when the message last moved.
    last_edit_timestamp: number | undefined;
    // Seconds since the epoch, when the message last moved to another
    // channel or topic; resolving or unresolving its topic does not
    // count.
    last_moved_timestamp: number | undefined;
    // From the historical flag: the message was sent to its channel
    // while the user was not subscribed. Undefined for a message
    // moved from another channel, as it says that of that channel.
    is_historical: boolean | undefined;
};

export type ChannelMessage = MessageBase & {
    type: "stream";
    stream_id: number;
    topic: string;
    // The links the server's linkifiers make of the topic, which
    // its recipient header offers.
    topic_links?: TopicLink[];
};

export type TopicLink = {text: string; url: string};

export type DirectMessage = MessageBase & {
    type: "private";
    // All participants, including the current user, sorted.
    recipient_ids: number[];
};

export type Message = ChannelMessage | DirectMessage;

// A message the server sends at a later time. A direct message's
// user_ids are the other participants, sorted, as a "dm" narrow's.
export type ScheduledMessage = {
    scheduled_message_id: number;
    // The Markdown, and the server's HTML of it.
    content: string;
    rendered_content: string;
    // Seconds since the epoch.
    scheduled_delivery_timestamp: number;
    // Whether the server could not send it at its time.
    failed: boolean;
} & ({type: "stream"; stream_id: number; topic: string} | {type: "private"; user_ids: number[]});

// A reminder about a message, which Notification Bot sends the
// current user at its time. Its content links the message, and
// quotes the user's note, if any.
export type Reminder = {
    reminder_id: number;
    // The Markdown, and the server's HTML of it.
    content: string;
    rendered_content: string;
    // Seconds since the epoch.
    scheduled_delivery_timestamp: number;
    // Whether the server could not send it at its time.
    failed: boolean;
    reminder_target_message_id: number;
};

// Where a message goes.
export type MessageRecipient =
    {kind: "channel"; channel_id: number; topic: string} | {kind: "dm"; user_ids: number[]};

export type TopicSummary = {
    topic: string;
    // The newest message id in the topic, for sorting.
    max_message_id: number;
};

// The messages loaded for one narrow, oldest first.
export type NarrowMessages = {
    message_ids: number[];
    // Whether the server has no older or newer messages.
    found_oldest: boolean;
    found_newest: boolean;
    // Whether there are older messages that the organization's plan
    // hides.
    history_limited?: boolean;
    loading: boolean;
    // Whether fetching the newest messages failed. Every feed of the
    // narrow shows the failure; load_narrow tries again.
    failed: boolean;
    // The newest message before the client lost its event queue, once
    // the messages missed since are here.
    caught_up_from_id?: number | undefined;
    // For a search, each message's content and topic as HTML with
    // the server's highlights of the matches, by message id.
    search_matches?: Record<number, SearchMatch>;
};

export type SearchMatch = {
    match_content: string;
    match_subject: string;
};

export type Realm = {
    realm_name: string;
    realm_icon_url: string;
    // The organization's URL, such as "https://chat.zulip.org".
    realm_url: string;
    // The URL patterns of the external account sites, by subtype,
    // such as "https://github.com/%(username)s" for "github". An
    // empty pattern links nowhere.
    realm_default_external_accounts: Record<string, string>;
    zulip_feature_level: number;
    // Limits in Unicode code points.
    max_message_length: number;
    max_topic_length: number;
    // The largest file the user may upload, in MiB; 0 when uploads
    // are off.
    max_file_upload_size_mib: number;
    // How often to repeat a "start" typing notification, and how
    // long after the last keystroke to send "stop".
    server_typing_started_wait_period_milliseconds: number;
    server_typing_stopped_wait_period_milliseconds: number;
    // How long another user shows as typing after their last "start"
    // notification, unless a "stop" comes first.
    server_typing_started_expiry_period_milliseconds: number;
    // Whether channel messages may go to the empty "general chat"
    // topic. Servers before feature level 392 send the deprecated
    // realm_mandatory_topics boolean instead, where true means
    // "disable_empty_topic".
    realm_topics_policy: "allow_empty_topic" | "disable_empty_topic";
    // How to show the empty topic, such as "general chat". Topics
    // in the state are "" for it.
    realm_empty_topic_display_name: string;
    // What each group setting of the organization, of a channel and of
    // a group may be set to, by the setting's name.
    server_supported_permission_settings: RegisterResponse["server_supported_permission_settings"];
    // Whether to mark guests with "(guest)" after their names.
    realm_enable_guest_user_indicator: boolean;
    // How many days after joining members become full members; with
    // 0, the two are the same.
    realm_waiting_period_threshold: number;
    // Whether to warn the user when they compose a direct message to
    // a guest.
    realm_enable_guest_user_dm_warning: boolean;
    // Whether the organization turned off presence, and with it the
    // user list.
    realm_presence_disabled: boolean;
    // When a demo organization will be deleted, in seconds since the
    // epoch; undefined for other organizations.
    demo_organization_scheduled_deletion_date: number | undefined;
    // Whether the server is old enough that the web app nags the user
    // to upgrade it.
    server_needs_upgrade: boolean;
    // How often to report the user's presence and fetch others'.
    server_presence_ping_interval_seconds: number;
    // How long since a user's last report they show as offline.
    server_presence_offline_threshold_seconds: number;
    // A JSON file with the names of the Unicode emoji the server
    // knows; see emoji_data.ts.
    server_emoji_data_url: string;
    // The language of a code block that names none, or "" for none.
    realm_default_code_block_language: string;
    // Who may use wildcard mentions in large channels and topics.
    realm_can_mention_many_users_group: GroupSettingValue;
    // Who may subscribe other users to the channels they can access,
    // in addition to whom each channel's settings allow.
    realm_can_add_subscribers_group: GroupSettingValue;
    // Who may send direct messages, and who may start a direct
    // message conversation; see dm_permission.ts.
    realm_direct_message_permission_group: GroupSettingValue;
    realm_direct_message_initiator_group: GroupSettingValue;
    // Who may create channels of each kind. Web-public channels also
    // need server_web_public_streams_enabled and
    // realm_enable_spectator_access.
    realm_can_create_public_channel_group: GroupSettingValue;
    realm_can_create_private_channel_group: GroupSettingValue;
    realm_can_create_web_public_channel_group: GroupSettingValue;
    // Who may invite new users by email, and who may create
    // reusable invitation links.
    realm_can_invite_users_group: GroupSettingValue;
    realm_create_multiuse_invite_group: GroupSettingValue;
    // Who may manage every user group.
    realm_can_manage_all_groups: GroupSettingValue;
    realm_enable_spectator_access: boolean;
    server_web_public_streams_enabled: boolean;
    // Limits in Unicode code points.
    max_stream_name_length: number;
    max_stream_description_length: number;
    // The words the server's full-text search leaves out.
    stop_words: string[];
    // The longest reminder note; undefined before feature level 415,
    // which added notes.
    max_reminder_note_length: number | undefined;
    // Who may edit, move and delete messages, and for how long after
    // sending, in seconds; null means no limit. See
    // message_permissions.ts.
    realm_allow_message_editing: boolean;
    realm_message_content_edit_limit_seconds: number | null;
    realm_message_content_delete_limit_seconds: number | null;
    realm_move_messages_within_stream_limit_seconds: number | null;
    realm_move_messages_between_streams_limit_seconds: number | null;
    realm_can_delete_any_message_group: GroupSettingValue;
    realm_can_delete_own_message_group: GroupSettingValue;
    realm_can_move_messages_between_channels_group: GroupSettingValue;
    realm_can_move_messages_between_topics_group: GroupSettingValue;
    // Who may resolve topics; undefined before feature level 367,
    // where moving messages between topics allowed it.
    realm_can_resolve_topics_group: GroupSettingValue | undefined;
    // Which edit history users may see: all of it, only moves, or
    // none. Servers before feature level 358 send the deprecated
    // realm_allow_edit_history boolean instead, where true means
    // "all".
    realm_message_edit_history_visibility_policy: MessageEditHistoryVisibilityPolicy;
    // Whether users may see who has read a message.
    realm_enable_read_receipts: boolean;
    // Who may create user groups.
    realm_can_create_groups: GroupSettingValue;
    // Who may see every user; guests may not, unless it is
    // role:everyone.
    realm_can_access_all_users_group: GroupSettingValue;
    // The Welcome Bot's message to new users, or "" for its default.
    realm_welcome_message_custom_text: string;
    // The channels new users join by default.
    realm_default_streams: number[];
    // The GIF provider the server has an API key for, in the web
    // app's order of preference: Tenor, KLIPY, then GIPHY. The
    // provider changes only with a server restart.
    gif_provider: GifProvider | undefined;
    // The highest rating of GIFs the organization allows, as an id of
    // gif_rating_policy_options, whose keys are the ratings, such as
    // "pg-13", and "disabled".
    realm_gif_rating_policy: number;
    gif_rating_policy_options: Record<string, number>;
};

export type MessageEditHistoryVisibilityPolicy = "all" | "moves" | "none";

export type GifProvider = {name: "tenor" | "klipy" | "giphy"; api_key: string};

// Who has a permission: the members of one group, or some users
// and the members of some groups.
export type GroupSettingValue = number | {direct_members: number[]; direct_subgroups: number[]};

export type UserGroup = {
    id: number;
    // System groups have names such as "role:members"; see
    // user_group_display_name.
    name: string;
    description: string;
    // Direct members only; members of subgroups are members too.
    members: number[];
    direct_subgroup_ids: number[];
    is_system_group: boolean;
    // Who created the group and when, in seconds since the epoch;
    // null for system groups and old groups.
    creator_id: number | null;
    date_created: number | null;
    // Who may mention the group.
    can_mention_group: GroupSettingValue;
    // Who may manage the group, add and remove its members, and join
    // and leave it.
    can_manage_group: GroupSettingValue;
    can_add_members_group: GroupSettingValue;
    can_remove_members_group: GroupSettingValue;
    can_join_group: GroupSettingValue;
    can_leave_group: GroupSettingValue;
    deactivated: boolean;
};

// A custom emoji of the organization.
export type RealmEmoji = {
    id: string;
    name: string;
    // Paths relative to the organization's URL. still_url is a still
    // image of an animated emoji, and null otherwise.
    source_url: string;
    still_url: string | null;
    deactivated: boolean;
    // The user who added it; null if the server does not know.
    author_id: number | null;
};

// A message the user saved to insert again, as the web app's
// saved_snippets.SavedSnippet.
export type SavedSnippet = {
    id: number;
    title: string;
    content: string;
    // In seconds since the epoch.
    date_created: number;
};

// An incoming webhook integration the server has, for generating
// its URL.
export type IncomingWebhookIntegration = {
    // Such as "github", in the URL.
    name: string;
    display_name: string;
    // The events the server can filter the notifications to, or null
    // for an integration that cannot filter them.
    all_event_types: string[] | null;
    // The URL's optional parameters, such as "branches".
    url_options: IntegrationUrlOption[];
};

export type IntegrationUrlOption = {
    key: string;
    label: string;
    // Such as "checkbox", "checkbox_enabled" or "text"; the URL
    // generator skips other types, as the web app's.
    input_type: string;
};

// A rule of the organization that links text matching a pattern,
// such as "#123" to an issue.
export type Linkifier = {
    id: number;
    // In re2 syntax, such as "#(?P<id>[0-9]+)".
    pattern: string;
    url_template: string;
    // A pasted URL that the URL template, or one of the alternative
    // ones, expands to becomes this text, such as "#{id}".
    reverse_template?: string | null | undefined;
    alternative_url_templates?: string[] | undefined;
};

// A message's Markdown, and its HTML with website previews.
export type UrlEmbedPreview = {content: string; rendered_content: string};

export type AppState = {
    realm: Realm;
    // The register fields the settings overlay reads, as the server
    // sent them and kept up to date by events.
    settings_data: SettingsData;
    current_user_id: number;
    // Whether nobody is signed in, and the client shows what anyone
    // may see: the organization's web-public channels. The server
    // then gives current_user_id as 0, which is nobody's id.
    is_spectator: boolean;
    // What only the server's own page tells about it. The defaults
    // until the client's first visit to that page.
    page_params: PageParams;
    users: Record<number, User>;
    // The organization's custom profile fields, in their order.
    custom_profile_fields: CustomProfileField[];
    // Only channels the current user is subscribed to.
    channels: Record<number, Channel>;
    // The organization's channel folders, by id, including archived
    // ones.
    channel_folders: Record<number, ChannelFolder>;
    // The other channels the current user can see. Archived channels
    // are left out.
    unsubscribed_channels: Record<number, ChannelInfo>;
    // The archived channels the current user can see, with their
    // subscription where the user is subscribed. The rest of the
    // client leaves them out, as if they were gone.
    archived_channels: Record<number, ChannelInfo | Channel>;
    // The channels that were renamed since the client started, by
    // their old name in lowercase, so that links with it still work.
    channel_ids_by_old_name: Record<string, number>;
    // The subscribers of channels, by channel id, for the channels
    // whose subscribers the client fetched.
    channel_subscribers: Record<number, ChannelSubscribers>;
    // The channels of other users, by user id, for the users whose
    // channels the client fetched. Kept as channel_subscribers keeps
    // subscribers, with channel ids for user ids.
    user_subscriptions: Record<number, ChannelSubscribers>;
    // Topics of subscribed channels, newest first.
    topics: Record<number, TopicSummary[]>;
    // The channels whose whole topic list was fetched, as Zulip's
    // stream_topic_history.has_history_for. The topics of the others
    // are only those of messages the client knows.
    fetched_topics: Record<number, true>;
    messages: Record<number, Message>;
    // The topics that channel messages were in when they were deleted
    // during this session, for links that still name the messages.
    topics_of_deleted_messages: Record<number, {channel_id: number; topic: string}>;
    // The moves during this session of messages that were not all
    // loaded, oldest first, for links that name such messages.
    moves_of_unloaded_messages: {message_ids: number[]; channel_id: number; topic: string}[];
    // Keyed by narrow_key().
    narrows: Record<string, NarrowMessages>;
    // The store holds every message the user received from this id
    // on, preloaded and then kept by events, as the web app's
    // recent_view_messages_data. Null until the preload arrives.
    held_from_id: number | null;
    // Unread message ids, kept from register and live events.
    unread_message_ids: Record<number, true>;
    // The channel and topic of each unread channel message (direct
    // messages are not listed), from register's unread_msgs and live
    // events, so that unread counts don't need the messages loaded.
    unread_channel_messages: Record<number, {stream_id: number; topic: string}>;
    // The number of unread_channel_messages in each topic, by channel
    // id, then by topic in lower case. Kept with them, so that a count
    // reads one number rather than every unread message.
    unread_topic_counts: Record<number, Record<string, number>>;
    // The number of unread direct messages: the unread_message_ids
    // that are not in unread_channel_messages. Kept as a number, since
    // counting the keys of a store record tracks every key.
    unread_direct_message_count: number;
    // The conversation of each unread direct message, as
    // direct_message_key() names it.
    unread_direct_messages: Record<number, string>;
    // The number of unread_direct_messages in each conversation, by
    // direct_message_key(), such as the unread count of a user in the
    // user list.
    unread_direct_message_counts: Record<string, number>;
    // The unread messages that mention the user, from register's
    // unread_msgs and live events, for the Mentions view's count, and
    // their number, kept with them.
    unread_mention_ids: Record<number, true>;
    unread_mention_count: number;
    // Whether register left out older unread messages, as it does
    // past 50,000.
    old_unreads_missing: boolean;
    // The messages the user starred, from register and live events,
    // for the Starred messages view's count, and their number, kept
    // with them.
    starred_message_ids: Record<number, true>;
    starred_message_count: number;
    // The current user's scheduled messages that are not sent yet,
    // by id.
    scheduled_messages: Record<number, ScheduledMessage>;
    // The current user's reminders that are not sent yet, by id.
    reminders: Record<number, Reminder>;
    // The current user's settings that the client uses.
    user_settings: UserSettings;
    // The last message that the server rendered again for a preview,
    // to add the websites it links to.
    url_embed_preview: UrlEmbedPreview | undefined;
    // Users' presence, by user id. Users not seen for a long time are
    // missing.
    presences: Record<number, UserPresence>;
    // What the next presence request passes as last_update_id, so
    // that the server sends only what changed.
    presence_last_update_id: number;
    // Whether presences has everyone who ever was active, not only
    // those seen in the last year.
    has_all_presences: boolean;
    // Users' status texts and emoji, by user id, for users who set
    // them.
    user_status_texts: Record<number, string>;
    user_status_emoji: Record<number, StatusEmoji>;
    // The users the current user muted, whom the user list hides.
    muted_user_ids: Record<number, true>;
    // The one-time notices the user has not dismissed yet, by name,
    // such as "visibility_policy_banner", and the one-time actions the
    // app has not done yet.
    one_time_notices: Record<string, true>;
    // The welcome video for new users, or null without one.
    navigation_tour_video_url: string | null;
    // The current user's visibility policy for topics that have one,
    // by channel id, then by topic in lower case.
    user_topics: Record<number, Record<string, VisibilityPolicy>>;
    // The organization's custom emoji, by id, including deactivated
    // ones, which old messages and reactions may still use.
    realm_emoji: Record<string, RealmEmoji>;
    // The organization's linkifiers, in the order the server applies
    // them.
    realm_linkifiers: Linkifier[];
    // The current user's saved snippets, by id.
    saved_snippets: Record<number, SavedSnippet>;
    // The current user's navigation views, by fragment: whether each
    // configured view is pinned. Empty before feature level 390.
    navigation_views: Record<string, NavigationView>;
    // The server's incoming webhook integrations, which change only
    // with a server upgrade.
    incoming_webhook_integrations: IncomingWebhookIntegration[];
    // The organization's user groups, by id, including deactivated
    // ones.
    user_groups: Record<number, UserGroup>;
    // The newest message id of each recent direct message
    // conversation, by dm_conversation_key(), from register and new
    // messages.
    recent_dm_conversations: Record<string, number>;
    // The messages the user sent that the server has not confirmed,
    // oldest first.
    local_echo_ids: number[];
    // The users typing in each conversation, sorted, by typing_key(),
    // and the users editing each message, by "edit:" and its id.
    // Conversations without typists may be missing or empty.
    typing_user_ids: Record<string, number[]>;
    // The history that Recent conversations fetched, over all
    // channels and direct messages, as the web app's
    // recent_view_message_list_data.
    recent_view_history: RecentViewHistory;
};

export type RecentViewHistory = {
    status: "not_loaded" | "loading" | "loaded" | "failed";
    // The oldest message fetched, from which "Load more" continues.
    oldest_message_id: number | undefined;
    // Whether the history reaches the first message.
    found_oldest: boolean;
};

// Whether the user muted, unmuted or followed a topic. Unmuting
// shows a topic of a muted channel; following also unmutes.
export type VisibilityPolicy = "muted" | "unmuted" | "followed";

export type UserSettings = {
    // Whether Enter sends a message, rather than Ctrl+Enter.
    enter_sends: boolean;
    // Whether times show as 14:30 rather than 2:30 PM.
    twenty_four_hour_time: boolean;
    // Whether the user shares their presence; if not, they see
    // themselves as offline.
    presence_enabled: boolean;
    // Whether the app fills a wide window, rather than keeping to a
    // centered width.
    fluid_layout_width: boolean;
    // Whether others see when the user types to them.
    send_private_typing_notifications: boolean;
    send_stream_typing_notifications: boolean;
    // Whether the user sees when others type to them; the server
    // sends typing events only then.
    receives_typing_notifications: boolean;
    // How to show emoji, such as "google" or "text". The client shows
    // Unicode emoji with the system's emoji font, unless "text" asks
    // for their names, as zulip-flutter does.
    emojiset: string;
    // Whether the left sidebar shows the number of starred messages.
    starred_message_counts: boolean;
    // The view that the logo and an empty hash open, which the left
    // sidebar gives the combined unread count.
    web_home_view: WebHomeView;
    // Whether to move channels without recent messages to the bottom
    // of the left sidebar: always, never, or automatically once the
    // user has many channels.
    demote_inactive_streams: "automatic" | "always" | "never";
    // Whether the left sidebar groups channels by channel folder.
    web_left_sidebar_show_channel_folders: boolean;
    // Whether the left sidebar's home view shows the combined unread
    // count.
    web_left_sidebar_unreads_count_summary: boolean;
    // Whether emoticons such as :) in the user's messages become
    // emoji.
    translate_emoticons: boolean;
    // Whether a message with few reactions names who reacted in its
    // reaction pills, rather than counting them.
    display_emoji_reaction_users: boolean;
    // Whether Esc, with nothing else to close, goes to the home view.
    web_escape_navigates_to_home_view: boolean;
    // Whether a right-click on a message opens its message actions
    // menu, instead of the browser's menu.
    web_right_click_opens_message_actions_menu: boolean;
    // Whether direct messages, mentions and alert words notify on
    // the desktop, and play a sound.
    enable_desktop_notifications: boolean;
    enable_sounds: boolean;
    // The defaults of channels' desktop_notifications,
    // audible_notifications and wildcard_mentions_notify.
    enable_stream_desktop_notifications: boolean;
    enable_stream_audible_notifications: boolean;
    wildcard_mentions_notify: boolean;
    // Whether every message in a followed topic notifies, and
    // whether wildcard mentions in one do.
    enable_followed_topic_desktop_notifications: boolean;
    enable_followed_topic_audible_notifications: boolean;
    enable_followed_topic_wildcard_mentions_notify: boolean;
    // Whether a direct message's notification shows its content,
    // rather than only who sent it.
    pm_content_in_desktop_notifications: boolean;
    // The notification sound's name, such as "zulip", or "none".
    notification_sound: string;
    // Whether drafts are synced to the server, and so to the user's
    // other clients.
    enable_drafts_synchronization: boolean;
    // When scrolling marks messages as read: in every view, only in
    // the view of one conversation, or never.
    web_mark_read_on_scroll_policy: MarkReadOnScrollPolicy;
    // Which channels in the left sidebar show their unread count as
    // a number, rather than a dot.
    web_stream_unreads_count_display_policy: StreamUnreadsCountDisplayPolicy;
    // Which unread messages the browser tab's title counts.
    desktop_icon_count_display: DesktopIconCountDisplay;
    // How the right sidebar lists users: names only, names with
    // their status text, or with avatars too.
    user_list_style: UserListStyle;
    // What clicking a channel opens in the web app, which decides
    // whether its menu offers "Go to channel feed".
    web_channel_default_view: WebChannelDefaultView;
    // Whether sending a message outside the current conversation
    // moves to the message's conversation.
    web_navigate_to_sent_message: boolean;
    // The UI's language, as a Zulip language code such as "de" or
    // "zh-hans".
    default_language: string;
};

export type MarkReadOnScrollPolicy = "always" | "conversation_only" | "never";

export type StreamUnreadsCountDisplayPolicy = "all_channels" | "unmuted_channels" | "no_channels";

// All unread messages; direct messages, mentions and followed
// topics; direct messages and mentions; or none.
export type DesktopIconCountDisplay =
    "all_messages" | "dm_mention_followed_topic" | "dm_mention" | "none";

export type UserListStyle = "compact" | "with_status" | "with_avatar";

export type WebChannelDefaultView =
    "top_topic" | "channel_feed" | "list_of_topics" | "top_unread_topic";

// Where to move messages, as PATCH /messages/{message_id} takes it.
export type MessageMove = {
    topic: string;
    // Another channel, or undefined to stay in the channel.
    stream_id: number | undefined;
    propagate_mode: "change_one" | "change_later" | "change_all";
    send_notification_to_old_thread: boolean;
    send_notification_to_new_thread: boolean;
};

// The server's answer to a sent message.
export type SentMessage = {
    message_id: number;
    // The topic's new visibility policy for the sender, if sending
    // the message changed it, as the user's settings to follow or
    // unmute topics they send to can.
    automatic_new_visibility_policy: VisibilityPolicy | undefined;
};

export type WebHomeView = "inbox" | "recent_topics" | "all_messages";

export type ViewSettingsChange = Partial<
    Pick<
        UserSettings,
        | "starred_message_counts"
        | "web_left_sidebar_unreads_count_summary"
        | "web_home_view"
        | "web_left_sidebar_show_channel_folders"
        | "web_stream_unreads_count_display_policy"
        | "web_channel_default_view"
    >
>;

// Which unread messages "Mark messages as read" marks, as the web
// app's mark_as_read_option.
export type MarkAllAsReadScope = "muted_topics" | "topics_not_followed" | "all_messages";

// What the UI can ask the data layer to do. Each returns when the
// request is done; failures surface as rejected promises, with an
// ApiError where the server answered.
export type AppActions = {
    // Loads messages for a narrow if they are not loaded or loading
    // yet, or if loading them failed. With an anchor, or a "date"
    // term, loads the messages around that message or day, unless
    // they are loaded already.
    load_narrow: (narrow: Narrow, anchor_message_id?: number) => Promise<void>;
    // Loads older messages for a narrow.
    load_older: (narrow: Narrow) => Promise<void>;
    // Fetches the newest messages over all conversations for Recent
    // conversations, unless they are loaded or loading.
    load_recent_view_history: () => Promise<void>;
    // Fetches older messages for Recent conversations, from the
    // oldest one fetched.
    load_more_recent_view_history: () => Promise<void>;
    // Loads newer messages for a narrow opened at an older message.
    load_newer: (narrow: Narrow) => Promise<void>;
    // Loads a narrow's oldest or newest messages in place of the
    // ones it has, unless it has them already, for the Home and End
    // keys.
    load_narrow_edge: (narrow: Narrow, edge: "oldest" | "newest") => Promise<void>;
    // Asks the server which of these new or changed messages belong
    // to a loaded narrow the client cannot check itself, such as a
    // search, and adds or removes them. Gives the ids of those that
    // do, or undefined if the narrow is not loaded.
    check_narrow_matches: (
        key: string,
        message_ids: number[],
    ) => Promise<ReadonlySet<number> | undefined>;
    // Asks the server for the id of a narrow's oldest message, or of
    // its first unread one, or of its first message at or after an ISO
    // 8601 time (from feature level 445), else its newest. Undefined
    // for a narrow without one.
    find_message_id: (
        narrow: Narrow,
        place: {anchor: "oldest" | "first_unread"} | {anchor: "date"; date: string},
    ) => Promise<number | undefined>;
    // Fetches a loaded narrow's messages again, as for a channel the
    // user is not subscribed to, whose events they do not receive.
    load_narrow_updates: (narrow: Narrow) => Promise<void>;
    // Lists a direct message conversation, by dm_conversation_key(),
    // again if the server has messages of it.
    find_dm_conversation: (key: string) => Promise<void>;
    // Fetches a channel's topic list from the server, once per
    // session, for topic suggestions. Failures are ignored; a later
    // call tries again.
    load_channel_topics: (channel_id: number) => void;
    // Fetches a channel's topic list from the server.
    refresh_topics: (channel_id: number) => Promise<void>;
    // Fetches a channel's topic list unless it was fetched this
    // session, and resolves once the store has it. Rejects if the
    // request fails; a later call tries again.
    fetch_channel_topics: (channel_id: number) => Promise<void>;
    // Sends a message with a local echo. When the send fails, the
    // echo stays, marked failed_request; on_delivered_late runs if
    // a resend of it succeeds, or its event shows that the server
    // has it after all. on_sent runs with the server's answer once the
    // message, or a resend of it, is sent.
    send_message: (
        to: {kind: "channel"; channel_id: number; topic: string} | {kind: "dm"; user_ids: number[]},
        content: string,
        options?: {on_delivered_late?: () => void; on_sent?: (sent: SentMessage) => void},
    ) => Promise<void>;
    // Schedules a message, and returns its id. The server's event
    // adds it to the state.
    schedule_message: (
        to: MessageRecipient,
        content: string,
        scheduled_delivery_timestamp: number,
    ) => Promise<number>;
    delete_scheduled_message: (scheduled_message_id: number) => Promise<void>;
    // Schedules a reminder about a message, and returns its id. The
    // server's event adds it to the state.
    create_reminder: (
        message_id: number,
        scheduled_delivery_timestamp: number,
        note: string,
    ) => Promise<number>;
    delete_reminder: (reminder_id: number) => Promise<void>;
    // Sends a failed message again.
    resend_message: (message_id: number) => Promise<void>;
    // Removes a failed message.
    dismiss_failed_message: (message_id: number) => void;
    mark_as_read: (message_ids: number[]) => Promise<void>;
    // Marks every unread message of a channel, topic or direct
    // message conversation as read: those the client knows of at
    // once, and the others when the server's events tell of them.
    mark_narrow_as_read: (narrow: Narrow) => Promise<void>;
    // Marks every message of a channel, topic or direct message
    // conversation as unread on the server. The server's events
    // then update the state.
    mark_narrow_as_unread: (narrow: Narrow) => Promise<void>;
    // An AI summary of a topic's recent messages, as HTML.
    get_topic_summary: (channel_id: number, topic: string) => Promise<string>;
    // Sets the current user's visibility policy for a topic, at once
    // and on the server; undefined removes it.
    set_topic_visibility_policy: (
        channel_id: number,
        topic: string,
        policy: VisibilityPolicy | undefined,
    ) => Promise<void>;
    // Change the current user's personal settings for a channel, and
    // mute or unmute a user, at once and on the server.
    set_subscription_property: (channel_id: number, change: SubscriptionProperty) => Promise<void>;
    set_user_muted: (user_id: number, muted: boolean) => Promise<void>;
    // Creates, edits or deletes one of the current user's saved
    // snippets. The store changes when the server's saved_snippets
    // event arrives.
    create_saved_snippet: (snippet: {title: string; content: string}) => Promise<void>;
    edit_saved_snippet: (
        saved_snippet_id: number,
        snippet: {title: string; content: string},
    ) => Promise<void>;
    delete_saved_snippet: (saved_snippet_id: number) => Promise<void>;
    // Pins a navigation view to the left sidebar, or moves it to the
    // "Other views" menu. The store changes when the server's
    // navigation_view event arrives.
    set_navigation_view_pinned: (fragment: string, is_pinned: boolean) => Promise<void>;
    // Fetches a channel's subscribers, unless they are loaded or
    // loading.
    load_channel_subscribers: (channel_id: number) => Promise<void>;
    // Subscribes the current user to a channel, or unsubscribes them.
    // The store changes when the server's subscription event
    // arrives.
    subscribe_to_channel: (channel_id: number) => Promise<void>;
    // Subscribes other users to a channel the current user is
    // subscribed to. The store changes with the server's peer_add
    // event.
    subscribe_users_to_channel: (channel_id: number, user_ids: number[]) => Promise<void>;
    unsubscribe_from_channel: (channel_id: number) => Promise<void>;
    // Fetches the channels a user is subscribed to, unless they are
    // loaded or loading.
    load_user_subscriptions: (user_id: number) => Promise<void>;
    // Subscribes a user, or unsubscribes them, as the user profile
    // does. The store changes with the server's events.
    subscribe_user: (channel_id: number, user_id: number) => Promise<void>;
    unsubscribe_user: (channel_id: number, user_id: number) => Promise<void>;
    // Adds a user to a user group, or removes them.
    set_user_group_member: (group_id: number, user_id: number, is_member: boolean) => Promise<void>;
    // An administrator's changes to a user or bot. The store changes
    // with the server's realm_user events.
    update_user: (user_id: number, change: UserChange) => Promise<void>;
    reactivate_user: (user_id: number) => Promise<void>;
    // Fetches the presence of a user the client has none of, as the
    // user card does.
    load_user_presence: (user_id: number) => Promise<void>;
    // Fetches the presence of everyone who ever was active, once.
    load_all_presences: () => Promise<void>;
    // Creates a channel. It appears in the store with the server's
    // events.
    create_channel: (channel: NewChannel) => Promise<void>;
    // Change user groups on the server, whose user_group events then
    // update the store.
    create_user_group: (group: NewUserGroup) => Promise<void>;
    update_user_group: (group_id: number, change: UserGroupChange) => Promise<void>;
    update_user_group_membership: (
        group_id: number,
        kind: "members" | "subgroups",
        change: MembershipChange,
    ) => Promise<void>;
    deactivate_user_group: (group_id: number) => Promise<void>;
    // Invite users by email, or create a reusable invitation link,
    // which it returns.
    send_invites: (
        invitation: Invitation & {emails: string[]; notify_referrer_on_join: boolean},
    ) => Promise<void>;
    create_invite_link: (invitation: Invitation) => Promise<string>;
    // The HTML the server renders for a message's Markdown, for a
    // preview. A message to a channel follows the channel's default
    // language for code blocks.
    render_message: (
        content: string,
        options?: {
            channel_id?: number | undefined;
            // Whether the server should fetch what it does not have
            // yet of the websites the message links to. They arrive
            // in the state's url_embed_preview.
            populate_url_embed_data?: boolean;
        },
    ) => Promise<string>;
    // Uploads a file for a message, reporting progress from 0 to 1.
    upload_file: (
        file: File,
        options: {on_progress?: (fraction: number) => void; signal?: AbortSignal},
    ) => Promise<{url: string; filename: string}>;
    // Tells the recipients that the user started or stopped typing.
    // Failures are ignored, as the notification only helps.
    set_typing_status: (to: TypingRecipient, op: "start" | "stop") => void;
    // Tells whoever would be notified of the edit that the user
    // started or stopped editing the message, the same way.
    set_message_edit_typing_status: (message_id: number, op: "start" | "stop") => void;
    // Changes the enter_sends setting at once, and on the server.
    set_enter_sends: (enter_sends: boolean) => Promise<void>;
    // Changes the presence_enabled setting at once, and on the
    // server. Without it, the user is invisible: others see them
    // as offline.
    set_presence_enabled: (presence_enabled: boolean) => Promise<void>;
    // Changes the user_list_style setting at once, and on the server.
    set_user_list_style: (user_list_style: UserListStyle) => Promise<void>;
    // Changes settings of the left sidebar's views, as the web app's
    // left sidebar menus do, at once and on the server.
    update_view_settings: (settings: ViewSettingsChange) => Promise<void>;
    // Marks every unread message of these as read, as the web app's
    // "Mark messages as read" dialog.
    mark_all_as_read: (scope: MarkAllAsReadScope) => Promise<void>;
    // Unstars every starred message, at once and on the server.
    unstar_all_messages: () => Promise<void>;
    // Sets or clears the current user's status. The server's
    // user_status event shows it.
    update_user_status: (status: UserStatusUpdate) => Promise<void>;
    // Toggles the current user's reaction.
    toggle_reaction: (message_id: number, reaction: Omit<Reaction, "user_id">) => Promise<void>;
    // Sends an event of a message's widget, such as a poll vote, as
    // JSON. The widget updates when the server sends the event back.
    send_submessage: (message_id: number, content: string) => Promise<void>;
    // Stars or unstars a message, at once and on the server.
    toggle_starred: (message_id: number) => Promise<void>;
    // Hides or shows a message's link previews, at once and on the
    // server.
    toggle_hide_link_previews: (message_id: number) => Promise<void>;
    // Collapses or uncollapses a message, at once and on the server.
    set_collapsed: (message_id: number, collapsed: boolean) => Promise<void>;
    // The message's Markdown, as its sender wrote it.
    get_raw_content: (message_id: number) => Promise<string>;
    // Where a message is now, and where it was before it was moved.
    get_message_location: (message_id: number) => Promise<MessageLocation>;
    // The Markdown of several messages, by message id, without those
    // that the server does not send.
    get_raw_contents: (message_ids: readonly number[]) => Promise<ReadonlyMap<number, string>>;
    // Who has read the message, by user ID, as far as they share
    // it.
    get_read_receipts: (message_id: number) => Promise<number[]>;
    // Replaces a message's content. Where the client renders the
    // Markdown as the server would, the message shows the edit at
    // once, as pending_edit, until the server confirms it; it shows
    // its old content again if the edit fails. The server's
    // update_message event shows the edit as the server rendered it.
    // on_echo runs, before this returns, if the message shows the
    // edit at once. With prev_content, the Markdown that the edit was
    // made from, the edit fails if someone changed the message since.
    // Returns the uploaded files that no message links to any more.
    edit_message: (
        message_id: number,
        content: string,
        options?: {prev_content?: string | undefined; on_echo?: () => void},
    ) => Promise<DetachedUpload[]>;
    // Moves a message, and the messages of its topic that
    // propagate_mode names, to another topic or channel. With
    // on_echo, a rename of the whole topic shows at once where it
    // can, and on_echo runs then; if the server refuses it, the topic
    // gets its old name back.
    move_messages: (
        message_id: number,
        move: MessageMove,
        options?: {on_echo?: () => void},
    ) => Promise<void>;
    // The message's versions, oldest first, as far as the
    // organization lets the user see them.
    get_message_history: (message_id: number) => Promise<MessageHistoryEntry[]>;
    // Removes the message at once. If the server refuses to delete
    // it, it comes back.
    delete_message: (message_id: number) => Promise<void>;
    // The id of the newest message of a topic on the server, if it
    // has any, as the web app's message_edit.with_first_message_id.
    // Moving or resolving a topic takes one of its messages.
    get_topic_message_id: (channel_id: number, topic: string) => Promise<number | undefined>;
    // Whether a message is the oldest and the newest of its topic on
    // the server, as the web app's
    // message_edit.is_message_oldest_or_newest.
    get_topic_placement: (
        channel_id: number,
        topic: string,
        message_id: number,
    ) => Promise<{is_oldest: boolean; is_newest: boolean}>;
    // The names of a channel's topics, newest first, fetched from the
    // server, for a channel whose topics the state does not keep.
    fetch_channel_topic_names: (channel_id: number) => Promise<string[]>;
    // Never shows the one-time notice again, in any client. With a
    // delay, for the welcome video only, Welcome Bot sends a reminder
    // to watch it.
    mark_one_time_notice_as_read: (name: string, reminder_delay_seconds?: number) => Promise<void>;
    // Resolves the topic of the message, or unresolves it, by moving
    // all of the topic's messages to the toggled name, at once and
    // on the server, which sends its notice to the topic.
    toggle_topic_resolved: (message_id: number, topic: string) => Promise<void>;
    // Deletes every message of a topic.
    delete_topic: (channel_id: number, topic: string) => Promise<void>;
    // Unstars the starred messages of a topic, at most the newest
    // 1000. The server's update_message_flags event then updates the
    // state.
    unstar_all_messages_in_topic: (channel_id: number, topic: string) => Promise<void>;
    // Marks a message, and the messages after it in the narrow, as
    // unread, as Zulip's unread_ops.mark_as_unread_from_here.
    mark_as_unread_from: (narrow: Narrow, message_id: number) => Promise<void>;
    // An object URL (blob:) with the contents of a file under
    // /user_uploads/, such as "/user_uploads/2/4e/m2A3MSq/zulip.txt"
    // or a thumbnail under "/user_uploads/thumbnail/". The file is
    // fetched with the API key, once per path for the session; calls
    // for one path share the request. The URLs stop working when the
    // session stops.
    get_upload_url: (path: string) => Promise<string>;
    // Whether the server made the thumbnail of an uploaded image,
    // such as "2/4e/m2A3MSq/photo.png".
    has_thumbnail: (path_id: string) => Promise<boolean>;
    log_out: () => void;
    // Changes how the app looks for a spectator, and keeps it in this
    // browser. name is the user setting's.
    set_spectator_setting: (name: string, value: string | number | boolean) => void;
    // Shows a spectator the login page.
    log_in: () => void;
};
