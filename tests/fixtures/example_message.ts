// Example messages, also scheduled ones and reminders.

import type {
    ChannelMessage,
    DirectMessage,
    Reminder,
    ScheduledMessage,
} from "../../src/state/types.ts";

const message_defaults = {
    sender_id: 8,
    sender_full_name: "King Hamlet",
    sender_email: "hamlet@zulip.com",
    avatar_url: null,
    timestamp: 1_764_500_000,
    content: "<p>Hello</p>",
    is_read: true,
    is_starred: false,
    hide_link_previews: false,
    is_collapsed: false,
    is_mentioned: false,
    is_stream_wildcard_mentioned: false,
    is_topic_wildcard_mentioned: false,
    is_mentioned_directly: false,
    has_alert_word: false,
    is_me_message: false,
    is_local_echo: false,
    last_edit_timestamp: undefined,
    last_moved_timestamp: undefined,
    is_historical: false,
};

export function make_channel_message(
    fields: Partial<ChannelMessage> & {id: number},
): ChannelMessage {
    return {
        ...message_defaults,
        reactions: [],
        submessages: [],
        type: "stream",
        stream_id: 9,
        topic: "lunch",
        ...fields,
    };
}

export function make_direct_message(fields: Partial<DirectMessage> & {id: number}): DirectMessage {
    return {
        ...message_defaults,
        reactions: [],
        submessages: [],
        type: "private",
        recipient_ids: [8, 11],
        ...fields,
    };
}

export function make_scheduled_message(
    fields: Partial<ScheduledMessage> & {scheduled_message_id: number},
): ScheduledMessage {
    const base = {
        content: "Hello later",
        rendered_content: "<p>Hello later</p>",
        scheduled_delivery_timestamp: 1_764_600_000,
        failed: false,
    };
    if (fields.type === "private") {
        return {...base, user_ids: [8], ...fields};
    }
    return {...base, stream_id: 9, topic: "lunch", ...fields, type: "stream"};
}

export function make_reminder(fields: Partial<Reminder> & {reminder_id: number}): Reminder {
    return {
        content: "You requested a reminder for the following message.",
        rendered_content: "<p>You requested a reminder for the following message.</p>",
        scheduled_delivery_timestamp: 1_764_600_000,
        failed: false,
        reminder_target_message_id: 1,
        ...fields,
    };
}
