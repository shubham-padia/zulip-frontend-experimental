// What the server's events change in a single message. The event
// reducers use these for the messages in the store, and catch_up for
// a message that was being fetched when the events came.

import type {ServerEvent, UpdateMessageEvent} from "../api/server_events.ts";
import {RESOLVED_TOPIC_PREFIX} from "../resolved_topic.ts";

import type {TopicPlace} from "./message_moves.ts";
import {is_mentioned} from "./messages.ts";
import type {Message} from "./types.ts";

type EventOf<T extends ServerEvent["type"]> = Extract<ServerEvent, {type: T}>;

export function change_reaction(message: Message, event: EventOf<"reaction">): void {
    // A user reacts at most once with each emoji, identified by its
    // type and code, as in the web app's reactions.ts.
    const index = message.reactions.findIndex(
        (reaction) =>
            reaction.user_id === event.user_id &&
            reaction.reaction_type === event.reaction_type &&
            reaction.emoji_code === event.emoji_code,
    );
    if (event.op === "add" && index === -1) {
        message.reactions.push({
            emoji_name: event.emoji_name,
            emoji_code: event.emoji_code,
            reaction_type: event.reaction_type,
            user_id: event.user_id,
        });
    } else if (event.op === "remove" && index !== -1) {
        message.reactions.splice(index, 1);
    }
}

export function add_submessage(message: Message, event: EventOf<"submessage">): void {
    if (message.submessages.some((submessage) => submessage.id === event.submessage_id)) {
        return;
    }
    const submessage = {
        id: event.submessage_id,
        message_id: event.message_id,
        sender_id: event.sender_id,
        msg_type: event.msg_type,
        content: event.content,
    };
    const index = message.submessages.findLastIndex(({id}) => id < submessage.id);
    message.submessages.splice(index + 1, 0, submessage);
}

// The edited message's flags and content.
export function change_content(message: Message, event: UpdateMessageEvent): void {
    message.is_mentioned = is_mentioned(event.flags);
    message.is_stream_wildcard_mentioned = event.flags.includes("stream_wildcard_mentioned");
    message.is_topic_wildcard_mentioned = event.flags.includes("topic_wildcard_mentioned");
    message.is_mentioned_directly = event.flags.includes("mentioned");
    message.has_alert_word = event.flags.includes("has_alert_word");
    if (event.rendered_content !== undefined) {
        delete message.pending_edit;
        message.content = event.rendered_content;
        message.is_me_message = event.is_me_message ?? message.is_me_message;
        // rendering_only events come from server-side rendering
        // updates, not from a user's edit.
        if (!event.rendering_only) {
            message.last_edit_timestamp = event.edit_timestamp;
        }
    }
}

// Whether a topic change only resolved or unresolved the topic.
function topic_resolve_toggled(new_topic: string, orig_topic: string): boolean {
    return (
        new_topic === RESOLVED_TOPIC_PREFIX + orig_topic ||
        orig_topic === RESOLVED_TOPIC_PREFIX + new_topic
    );
}

// The channel and topic that an event moves messages from and to, if
// it moves any.
export function move_places(
    event: UpdateMessageEvent,
): {from: TopicPlace; to: TopicPlace} | undefined {
    if (event.stream_id === undefined || event.orig_subject === undefined) {
        return undefined;
    }
    return {
        from: {stream_id: event.stream_id, topic: event.orig_subject},
        to: {
            stream_id: event.new_stream_id ?? event.stream_id,
            topic: event.subject ?? event.orig_subject,
        },
    };
}

export function change_place(message: Message, event: UpdateMessageEvent): void {
    const places = move_places(event);
    if (places === undefined || message.type !== "stream") {
        return;
    }
    const {from, to} = places;
    // As the web app's message_events, resolving or unresolving a
    // topic does not mark its messages as moved.
    if (
        to.stream_id !== from.stream_id ||
        (to.topic !== from.topic && !topic_resolve_toggled(to.topic, from.topic))
    ) {
        message.last_moved_timestamp = event.edit_timestamp;
    }
    if (to.stream_id !== from.stream_id) {
        message.is_historical = undefined;
    }
    message.stream_id = to.stream_id;
    message.topic = to.topic;
    if (event.topic_links !== undefined) {
        message.topic_links = event.topic_links;
    }
}

function change_flag(message: Message, event: EventOf<"update_message_flags">): void {
    const value = event.op === "add";
    switch (event.flag) {
        case "read":
            message.is_read = value;
            return;
        case "starred":
            message.is_starred = value;
            return;
        case "collapsed":
            message.is_collapsed = value;
            return;
        case "hide_link_previews":
            message.hide_link_previews = value;
    }
}

// Applies the events that came while a message was being fetched to
// the fetched copy, which the server may have made before them. Each
// does nothing to a copy that already has it. Returns whether the
// message still exists.
export function catch_up(message: Message, events: readonly ServerEvent[]): boolean {
    for (const event of events) {
        switch (event.type) {
            case "reaction":
                if (event.message_id === message.id) {
                    change_reaction(message, event);
                }
                break;
            case "submessage":
                if (event.message_id === message.id) {
                    add_submessage(message, event);
                }
                break;
            case "update_message":
                if (event.message_id === message.id) {
                    change_content(message, event);
                }
                if (event.message_ids.includes(message.id)) {
                    change_place(message, event);
                }
                break;
            case "update_message_flags":
                if (
                    event.messages.includes(message.id) ||
                    (event.flag === "read" && event.op === "add" && event.all)
                ) {
                    change_flag(message, event);
                }
                break;
            case "delete_message":
                if (event.message_ids.includes(message.id)) {
                    return false;
                }
        }
    }
    return true;
}
