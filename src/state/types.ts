// The client's view of the server state, after validation. The
// fields follow the API's names (https://zulip.com/api/), so code can
// be compared with the Zulip web app. "Channel" is the user-facing
// name for what the API calls a stream.

import type {Narrow} from "../narrow_url.ts";

export type User = {
    user_id: number;
    full_name: string;
    email: string;
    avatar_url: string | null;
    is_bot: boolean;
    is_active: boolean;
};

export type Channel = {
    stream_id: number;
    name: string;
    description: string;
    // Server-rendered HTML of the description.
    rendered_description: string;
    // A CSS color, such as "#76ce90".
    color: string;
    invite_only: boolean;
    is_web_public: boolean;
    is_muted: boolean;
    pin_to_top: boolean;
    // Whether the channel allows messages in the empty topic
    // ("general chat"); "inherit" follows realm_topics_policy.
    topics_policy: ChannelTopicsPolicy;
};

export type ChannelTopicsPolicy =
    "inherit" | "allow_empty_topic" | "disable_empty_topic" | "empty_topic_only";

export type Reaction = {
    emoji_name: string;
    emoji_code: string;
    reaction_type: "unicode_emoji" | "realm_emoji" | "zulip_extra_emoji";
    user_id: number;
};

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
    // From the message's flags.
    is_read: boolean;
    is_starred: boolean;
    // Mentioned in any way: personally, by a user group, or by a
    // wildcard such as @**all** or @**topic**.
    is_mentioned: boolean;
    // From the stream_wildcard_mentioned flag: @**all**,
    // @**everyone** or @**channel**.
    is_stream_wildcard_mentioned: boolean;
    // From the topic_wildcard_mentioned flag: @**topic**.
    is_topic_wildcard_mentioned: boolean;
    // A "/me" message, whose content starts with "/me ".
    is_me_message: boolean;
    // A message sent from this client that the server has not
    // confirmed yet. Its id is a local id, not a server id.
    is_local_echo: boolean;
    // Seconds since the epoch, when the content was last edited.
    last_edit_timestamp: number | undefined;
};

export type ChannelMessage = MessageBase & {
    type: "stream";
    stream_id: number;
    topic: string;
};

export type DirectMessage = MessageBase & {
    type: "private";
    // All participants, including the current user, sorted.
    recipient_ids: number[];
};

export type Message = ChannelMessage | DirectMessage;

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
    loading: boolean;
    // Whether fetching the newest messages failed. Every feed of the
    // narrow shows the failure; load_narrow tries again.
    failed: boolean;
};

export type Realm = {
    realm_name: string;
    realm_icon_url: string;
    zulip_feature_level: number;
    // Limits in Unicode code points.
    max_message_length: number;
    max_topic_length: number;
    // Whether channel messages may go to the empty "general chat"
    // topic. Servers before feature level 392 send the deprecated
    // realm_mandatory_topics boolean instead, where true means
    // "disable_empty_topic".
    realm_topics_policy: "allow_empty_topic" | "disable_empty_topic";
    // How to show the empty topic, such as "general chat". Topics
    // in the state are "" for it.
    realm_empty_topic_display_name: string;
    // A JSON file with the names of the Unicode emoji the server
    // knows; see emoji_data.ts.
    server_emoji_data_url: string;
    // The language of a code block that names none, or "" for none.
    realm_default_code_block_language: string;
    // Who may use wildcard mentions in large channels and topics.
    realm_can_mention_many_users_group: GroupSettingValue;
    // Who may send direct messages, and who may start a direct
    // message conversation; see dm_permission.ts.
    realm_direct_message_permission_group: GroupSettingValue;
    realm_direct_message_initiator_group: GroupSettingValue;
};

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
    // Who may mention the group.
    can_mention_group: GroupSettingValue;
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
};

export type AppState = {
    realm: Realm;
    current_user_id: number;
    users: Record<number, User>;
    // Only channels the current user is subscribed to.
    channels: Record<number, Channel>;
    // Topics of subscribed channels, newest first.
    topics: Record<number, TopicSummary[]>;
    messages: Record<number, Message>;
    // Keyed by narrow_key().
    narrows: Record<string, NarrowMessages>;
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
    // The current user's settings that the client uses.
    user_settings: UserSettings;
    // The current user's visibility policy for topics that have one,
    // by channel id, then by topic in lower case.
    user_topics: Record<number, Record<string, VisibilityPolicy>>;
    // The organization's custom emoji, by id, including deactivated
    // ones, which old messages and reactions may still use.
    realm_emoji: Record<string, RealmEmoji>;
    // The organization's user groups, by id, including deactivated
    // ones.
    user_groups: Record<number, UserGroup>;
    // The newest message id of each recent direct message
    // conversation, by dm_conversation_key(), from register and new
    // messages.
    recent_dm_conversations: Record<string, number>;
    // Users the current user muted. Typeaheads leave them out.
    muted_user_ids: number[];
};

// Whether the user muted, unmuted or followed a topic. Unmuting
// shows a topic of a muted channel; following also unmutes.
export type VisibilityPolicy = "muted" | "unmuted" | "followed";

export type UserSettings = {
    // Whether Enter sends a message, rather than Ctrl+Enter.
    enter_sends: boolean;
    // Whether times show as 14:30 rather than 2:30 PM.
    twenty_four_hour_time: boolean;
    // How to show emoji, such as "google" or "text". The client shows
    // Unicode emoji with the system's emoji font, unless "text" asks
    // for their names, as zulip-flutter does.
    emojiset: string;
};

export type Account = {
    email: string;
    api_key: string;
};

// What the UI can ask the data layer to do. Each returns when the
// request is done; failures surface as rejected promises, with an
// ApiError where the server answered.
export type AppActions = {
    // Loads messages for a narrow if they are not loaded or loading
    // yet, or if loading them failed.
    load_narrow: (narrow: Narrow) => Promise<void>;
    // Loads older messages for a narrow.
    load_older: (narrow: Narrow) => Promise<void>;
    // Fetches a channel's topic list from the server, once per
    // session, for topic suggestions. Failures are ignored; a later
    // call tries again.
    load_channel_topics: (channel_id: number) => void;
    // Sends a message with a local echo.
    send_message: (
        to: {kind: "channel"; channel_id: number; topic: string} | {kind: "dm"; user_ids: number[]},
        content: string,
    ) => Promise<void>;
    mark_as_read: (message_ids: number[]) => Promise<void>;
    // Toggles the current user's reaction.
    toggle_reaction: (message_id: number, reaction: Omit<Reaction, "user_id">) => Promise<void>;
    // An object URL (blob:) with the contents of a file under
    // /user_uploads/, such as "/user_uploads/2/4e/m2A3MSq/zulip.txt"
    // or a thumbnail under "/user_uploads/thumbnail/". The file is
    // fetched with the API key, once per path for the session; calls
    // for one path share the request. The URLs stop working when the
    // session stops.
    get_upload_url: (path: string) => Promise<string>;
    log_out: () => void;
};
