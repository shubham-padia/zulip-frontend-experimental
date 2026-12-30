// REST endpoints for messages, flags, reactions, topics and
// uploaded files. See https://zulip.com/api/.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {ApiError, api_request} from "./client.ts";
import type {FetchedMessage} from "./server_message.ts";
import {fetched_message_schema} from "./server_message.ts";

export type NarrowTerm = {
    operator: string;
    operand: string | number | number[];
    negated?: boolean;
};

const get_messages_response_schema = z.object({
    messages: z.array(fetched_message_schema),
    found_oldest: z.boolean(),
    found_newest: z.boolean(),
    // Whether the organization's plan hides older messages.
    history_limited: z.optional(z.boolean()),
});
export type GetMessagesResponse = {
    messages: FetchedMessage[];
    found_oldest: boolean;
    found_newest: boolean;
    history_limited?: boolean | undefined;
};

// GET /messages takes the "date" anchor from this feature level on.
export const DATE_ANCHOR_FEATURE_LEVEL = 445;

// Without it, the server refuses to show a spectator any messages.
const web_public_term: NarrowTerm = {
    operator: "channels",
    operand: "web-public",
    negated: false,
};

// How GET /messages sends each message.
const message_format_params = {
    apply_markdown: true,
    client_gravatar: false,
    allow_empty_topic_name: true,
};

export async function get_messages(options: {
    account: Account;
    narrow: NarrowTerm[];
    // "date" is the first message at or after anchor_date, new in
    // DATE_ANCHOR_FEATURE_LEVEL.
    anchor: "newest" | "oldest" | "first_unread" | "date" | number;
    anchor_date?: string | undefined;
    num_before: number;
    num_after: number;
    // Whether the response includes the anchor message itself.
    include_anchor?: boolean;
    signal?: AbortSignal;
}): Promise<GetMessagesResponse> {
    return api_request({
        account: options.account,
        method: "GET",
        path: "/messages",
        params: {
            narrow:
                options.account.is_spectator === true
                    ? [...options.narrow, web_public_term]
                    : options.narrow,
            anchor: options.anchor,
            anchor_date: options.anchor_date,
            include_anchor: options.include_anchor ?? false,
            num_before: options.num_before,
            num_after: options.num_after,
            ...message_format_params,
        },
        schema: get_messages_response_schema,
        ...(options.signal !== undefined && {signal: options.signal}),
    });
}

// The messages with these ids. Those that are gone, or that the user
// may not see, are missing from the response.
export async function get_messages_by_id(options: {
    account: Account;
    message_ids: readonly number[];
    signal?: AbortSignal;
}): Promise<Pick<GetMessagesResponse, "messages">> {
    return api_request({
        account: options.account,
        method: "GET",
        path: "/messages",
        params: {message_ids: options.message_ids, ...message_format_params},
        schema: z.object({messages: z.array(fetched_message_schema)}),
        ...(options.signal !== undefined && {signal: options.signal}),
    });
}

const matches_narrow_response_schema = z.object({
    messages: z.record(
        z.string(),
        z.object({match_content: z.string(), match_subject: z.string()}),
    ),
});

// Which of these messages match a narrow, with the search highlights
// of each that does, by message id. For narrows the client cannot
// check itself, such as a search.
export async function get_messages_matching_narrow(options: {
    account: Account;
    message_ids: number[];
    narrow: NarrowTerm[];
    signal?: AbortSignal;
}): Promise<Map<number, {match_content: string; match_subject: string}>> {
    const response = await api_request({
        account: options.account,
        method: "GET",
        path: "/messages/matches_narrow",
        params: {msg_ids: options.message_ids, narrow: options.narrow},
        schema: matches_narrow_response_schema,
        ...(options.signal !== undefined && {signal: options.signal}),
    });
    return new Map(Object.entries(response.messages).map(([id, match]) => [Number(id), match]));
}

export async function send_message(options: {
    account: Account;
    to: {type: "stream"; stream_id: number; topic: string} | {type: "private"; user_ids: number[]};
    content: string;
    // Ties the server's event for the message to its local echo, if it
    // has one.
    echo?: {queue_id: string; local_id: string};
    signal?: AbortSignal;
}): Promise<{id: number; automatic_new_visibility_policy?: number | undefined}> {
    return api_request({
        account: options.account,
        method: "POST",
        path: "/messages",
        params: {
            ...(options.to.type === "stream"
                ? {type: "stream", to: options.to.stream_id, topic: options.to.topic}
                : {type: "direct", to: options.to.user_ids}),
            content: options.content,
            ...options.echo,
            read_by_sender: true,
        },
        // automatic_new_visibility_policy is from feature level 218.
        schema: z.object({
            id: z.number(),
            automatic_new_visibility_policy: z.optional(z.number()),
        }),
        ...(options.signal !== undefined && {signal: options.signal}),
    });
}

// Renders Markdown as the server would render a message with it.
export async function render_message(
    account: Account,
    content: string,
    options: {
        // From feature level 513: whether to fetch data about the
        // links for a url_embed_data event, if it is not there yet.
        populate_url_embed_data?: boolean;
        // From feature level 530: the language of code blocks that
        // name none, in place of the organization's default.
        default_code_block_language?: string;
    } = {},
    signal?: AbortSignal,
): Promise<string> {
    const response = await api_request({
        account,
        method: "POST",
        path: "/messages/render",
        params: {content, ...options},
        schema: z.object({rendered: z.string()}),
        ...(signal !== undefined && {signal}),
    });
    return response.rendered;
}

export async function update_reaction(options: {
    account: Account;
    op: "add" | "remove";
    message_id: number;
    emoji_name: string;
    emoji_code: string;
    reaction_type: string;
    signal?: AbortSignal;
}): Promise<void> {
    await api_request({
        account: options.account,
        method: options.op === "add" ? "POST" : "DELETE",
        path: `/messages/${options.message_id}/reactions`,
        params: {
            emoji_name: options.emoji_name,
            emoji_code: options.emoji_code,
            reaction_type: options.reaction_type,
        },
        schema: z.object({}),
        ...(options.signal !== undefined && {signal: options.signal}),
    });
}

// Sends an event of a message's widget, such as a vote in a poll, as
// JSON. Zulip's own apps use this endpoint for widgets, though the
// API documentation does not list it yet; see the submessage event.
export async function send_submessage(options: {
    account: Account;
    message_id: number;
    content: string;
    signal?: AbortSignal;
}): Promise<void> {
    await api_request({
        account: options.account,
        method: "POST",
        path: "/submessage",
        params: {
            message_id: options.message_id,
            msg_type: "widget",
            content: options.content,
        },
        schema: z.object({}),
        ...(options.signal !== undefined && {signal: options.signal}),
    });
}

const topics_response_schema = z.object({
    topics: z.array(z.object({name: z.string(), max_id: z.number()})),
});

export async function get_channel_topics(
    account: Account,
    channel_id: number,
    signal?: AbortSignal,
): Promise<{name: string; max_id: number}[]> {
    const response = await api_request({
        account,
        method: "GET",
        path: `/users/me/${channel_id}/topics`,
        params: {allow_empty_topic_name: true},
        schema: topics_response_schema,
        ...(signal !== undefined && {signal}),
    });
    return response.topics;
}

// The message's Markdown, as the sender wrote it, for quoting and
// editing.
export async function get_raw_message_content(
    account: Account,
    message_id: number,
    signal?: AbortSignal,
): Promise<string> {
    const response = await api_request({
        account,
        method: "GET",
        path: `/messages/${message_id}`,
        params: {apply_markdown: false, allow_empty_topic_name: true},
        schema: z.object({raw_content: z.string()}),
        ...(signal !== undefined && {signal}),
    });
    return response.raw_content;
}

const message_location_schema = z.object({
    message: z.intersection(
        z.discriminatedUnion("type", [
            z.object({type: z.literal("stream"), stream_id: z.number(), subject: z.string()}),
            z.object({
                type: z.literal("private"),
                display_recipient: z.array(z.object({id: z.number()})),
            }),
        ]),
        z.object({
            // Newest first. Left out where the user may not see it.
            edit_history: z.optional(
                z.array(
                    z.object({
                        prev_stream: z.optional(z.number()),
                        prev_topic: z.optional(z.string()),
                    }),
                ),
            ),
        }),
    ),
});

type TopicPlace = {stream_id: number; topic: string};

// The conversation a message is in now, and the topics that it was
// moved from, as far as the user may see them.
export type MessageLocation =
    | ({type: "stream"} & TopicPlace & {past_places: TopicPlace[]})
    | {type: "private"; user_ids: number[]};

export async function get_message_location(
    account: Account,
    message_id: number,
    signal?: AbortSignal,
): Promise<MessageLocation> {
    const {message} = await api_request({
        account,
        method: "GET",
        path: `/messages/${message_id}`,
        params: {allow_empty_topic_name: true},
        schema: message_location_schema,
        ...(signal !== undefined && {signal}),
    });
    if (message.type === "private") {
        return {type: "private", user_ids: message.display_recipient.map(({id}) => id)};
    }
    // As the web app's stream_and_topic_exist_in_edit_history, each
    // change says only what it changed.
    const past_places: TopicPlace[] = [];
    let {stream_id, subject: topic} = message;
    const changes = message.edit_history ?? [];
    for (const change of changes) {
        if (change.prev_stream === undefined && change.prev_topic === undefined) {
            continue;
        }
        stream_id = change.prev_stream ?? stream_id;
        topic = change.prev_topic ?? topic;
        past_places.push({stream_id, topic});
    }
    return {
        type: "stream",
        stream_id: message.stream_id,
        topic: message.subject,
        past_places,
    };
}

// An AI summary of the recent messages of a narrow, as HTML. Only
// where the register response's server_can_summarize_topics is true.
export async function get_messages_summary(
    account: Account,
    narrow: NarrowTerm[],
    signal?: AbortSignal,
): Promise<string> {
    const response = await api_request({
        account,
        method: "GET",
        path: "/messages/summary",
        params: {narrow},
        schema: z.object({summary: z.string()}),
        ...(signal !== undefined && {signal}),
    });
    return response.summary;
}

// The Markdown of several messages, by message id, without those the
// server did not send. A narrow to their channel includes messages from
// before the user subscribed to it.
export async function get_raw_message_contents(options: {
    account: Account;
    message_ids: readonly number[];
    narrow: NarrowTerm[];
    signal?: AbortSignal;
}): Promise<Map<number, string>> {
    const response = await api_request({
        account: options.account,
        method: "GET",
        path: "/messages",
        params: {
            message_ids: options.message_ids,
            narrow: options.narrow,
            apply_markdown: false,
            allow_empty_topic_name: true,
        },
        schema: z.object({
            messages: z.array(z.object({id: z.number(), content: z.string()})),
        }),
        ...(options.signal !== undefined && {signal: options.signal}),
    });
    return new Map(response.messages.map(({id, content}) => [id, content]));
}

// The Markdown of the first messages of a narrow after one.
export async function get_raw_message_contents_after(options: {
    account: Account;
    narrow: NarrowTerm[];
    message_id: number;
    count: number;
    signal: AbortSignal;
}): Promise<string[]> {
    const response = await api_request({
        account: options.account,
        method: "GET",
        path: "/messages",
        params: {
            narrow: options.narrow,
            anchor: options.message_id,
            include_anchor: false,
            num_before: 0,
            num_after: options.count,
            apply_markdown: false,
            allow_empty_topic_name: true,
        },
        schema: z.object({messages: z.array(z.object({content: z.string()}))}),
        signal: options.signal,
    });
    return response.messages.map(({content}) => content);
}

// One version of a message, as GET /messages/{id}/history sends
// it: the message after an edit or move, or as first sent.
const message_history_entry_schema = z.object({
    timestamp: z.number(),
    // Null only for edits before March 2017.
    user_id: z.nullable(z.number()),
    topic: z.string(),
    prev_topic: z.optional(z.string()),
    stream: z.optional(z.number()),
    prev_stream: z.optional(z.number()),
    rendered_content: z.optional(z.string()),
    prev_content: z.optional(z.string()),
    // An HTML diff with the previous version, with
    // highlight_text_inserted and highlight_text_deleted spans.
    content_html_diff: z.optional(z.string()),
});
export type MessageHistoryEntry = z.infer<typeof message_history_entry_schema>;

// The message's versions, oldest first, as the organization's
// message_edit_history_visibility_policy lets the user see them.
export async function get_message_history(options: {
    account: Account;
    message_id: number;
    signal?: AbortSignal | undefined;
}): Promise<MessageHistoryEntry[]> {
    const response = await api_request({
        account: options.account,
        method: "GET",
        path: `/messages/${options.message_id}/history`,
        params: {allow_empty_topic_name: true},
        schema: z.object({message_history: z.array(message_history_entry_schema)}),
        ...(options.signal !== undefined && {signal: options.signal}),
    });
    return response.message_history;
}

// The users who have read the message and share their read
// receipts, by ID. The sender is never among them.
export async function get_read_receipts(
    account: Account,
    message_id: number,
    signal?: AbortSignal,
): Promise<number[]> {
    const response = await api_request({
        account,
        method: "GET",
        path: `/messages/${message_id}/read_receipts`,
        schema: z.object({user_ids: z.array(z.number())}),
        ...(signal !== undefined && {signal}),
    });
    return response.user_ids;
}

// Edits a message's content, or moves it, with the messages around
// it that propagate_mode names, to another topic or channel. A
// message's content and channel cannot change in one request.
const detached_upload_schema = z.object({id: z.number(), name: z.string(), path_id: z.string()});
// An uploaded file that an edit removed from the last message that
// linked to it.
export type DetachedUpload = z.infer<typeof detached_upload_schema>;

export async function update_message(options: {
    account: Account;
    message_id: number;
    content?: string | undefined;
    // The SHA-256 hash of the Markdown that the new content was made
    // from. If the message has other content by now, the server
    // refuses the edit with the code EXPECTATION_MISMATCH, from
    // feature level 379.
    prev_content_sha256?: string | undefined;
    topic?: string | undefined;
    stream_id?: number | undefined;
    propagate_mode?: "change_one" | "change_later" | "change_all" | undefined;
    send_notification_to_old_thread?: boolean | undefined;
    send_notification_to_new_thread?: boolean | undefined;
    signal?: AbortSignal | undefined;
}): Promise<DetachedUpload[]> {
    const {detached_uploads = []} = await api_request({
        account: options.account,
        method: "PATCH",
        path: `/messages/${options.message_id}`,
        params: {
            content: options.content,
            prev_content_sha256: options.prev_content_sha256,
            topic: options.topic,
            stream_id: options.stream_id,
            propagate_mode: options.propagate_mode,
            send_notification_to_old_thread: options.send_notification_to_old_thread,
            send_notification_to_new_thread: options.send_notification_to_new_thread,
        },
        // From feature level 285.
        schema: z.object({detached_uploads: z.optional(z.array(detached_upload_schema))}),
        ...(options.signal !== undefined && {signal: options.signal}),
    });
    return detached_uploads;
}

// Whether an edit failed since the message changed after the user
// started editing it.
export function is_edit_conflict(error: unknown): boolean {
    return error instanceof ApiError && error.code === "EXPECTATION_MISMATCH";
}

const move_time_limit_schema = z.object({
    first_message_id_allowed_to_move: z.number(),
    total_messages_allowed_to_move: z.number(),
    total_messages_in_topic: z.number(),
});
export type MoveTimeLimit = z.infer<typeof move_time_limit_schema>;

// Which of a topic's messages the user may still move, from the
// error the server sends when a move of the whole topic reaches
// messages older than the organization's time limits; undefined
// for any other error.
export function move_time_limit_of(error: unknown): MoveTimeLimit | undefined {
    if (!(error instanceof ApiError) || error.code !== "MOVE_MESSAGES_TIME_LIMIT_EXCEEDED") {
        return undefined;
    }
    const parsed = move_time_limit_schema.safeParse(error.body);
    return parsed.success ? parsed.data : undefined;
}

export async function delete_message(
    account: Account,
    message_id: number,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/messages/${message_id}`,
        params: {},
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

export async function update_message_flags(options: {
    account: Account;
    message_ids: number[];
    op: "add" | "remove";
    flag: "read" | "starred" | "hide_link_previews" | "collapsed";
    signal?: AbortSignal;
}): Promise<void> {
    await api_request({
        account: options.account,
        method: "POST",
        path: "/messages/flags",
        params: {messages: options.message_ids, op: options.op, flag: options.flag},
        schema: z.object({}),
        ...(options.signal !== undefined && {signal: options.signal}),
    });
}

const update_flags_for_narrow_response_schema = z.object({
    processed_count: z.number(),
    updated_count: z.number(),
    first_processed_id: z.nullable(z.number()),
    last_processed_id: z.nullable(z.number()),
    found_oldest: z.boolean(),
    found_newest: z.boolean(),
    // Channels whose messages cannot be unread, as the user is not
    // subscribed.
    ignored_because_not_subscribed_channels: z.optional(z.array(z.number())),
});
export type UpdateFlagsForNarrowResponse = z.infer<typeof update_flags_for_narrow_response_schema>;

// Adds or removes a flag for a range of the messages of a narrow,
// from the anchor on. A response that has not found the newest
// message asks for another request after last_processed_id.
export async function update_message_flags_for_narrow(options: {
    account: Account;
    narrow: NarrowTerm[];
    anchor: "oldest" | number;
    include_anchor: boolean;
    num_after: number;
    op: "add" | "remove";
    flag: "read";
    signal?: AbortSignal;
}): Promise<UpdateFlagsForNarrowResponse> {
    return api_request({
        account: options.account,
        method: "POST",
        path: "/messages/flags/narrow",
        params: {
            narrow: options.narrow,
            anchor: options.anchor,
            include_anchor: options.include_anchor,
            num_before: 0,
            num_after: options.num_after,
            op: options.op,
            flag: options.flag,
        },
        schema: update_flags_for_narrow_response_schema,
        ...(options.signal !== undefined && {signal: options.signal}),
    });
}

// Reports a message to the organization's moderation request
// channel; see https://zulip.com/api/report-message. From feature
// level 382.
export async function report_message(
    account: Account,
    message_id: number,
    report: {report_type: string; description: string},
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: `/messages/${message_id}/report`,
        params: report,
        schema: z.object({}),
    });
}
