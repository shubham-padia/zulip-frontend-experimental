// Schemas for messages as the server sends them, in GET /messages
// and in message events. Adapted from zulip/zulip's
// web/src/server_message.ts (Apache-2.0), keeping only the fields
// this client uses. Unknown fields are dropped, not rejected.

import * as z from "zod/mini";

export const reaction_type_schema = z.enum(["unicode_emoji", "realm_emoji", "zulip_extra_emoji"]);

export const server_reaction_schema = z.object({
    emoji_name: z.string(),
    emoji_code: z.string(),
    reaction_type: reaction_type_schema,
    user_id: z.number(),
});

// Data of widgets such as polls; see src/widgets/.
export const submessage_schema = z.object({
    id: z.number(),
    message_id: z.number(),
    sender_id: z.number(),
    msg_type: z.string(),
    // JSON, which the widget validates.
    content: z.string(),
});
export type Submessage = z.infer<typeof submessage_schema>;

// A link that a linkifier makes of the topic, such as an issue
// number, or a URL in the topic.
export const topic_link_schema = z.object({
    text: z.string(),
    url: z.string(),
});

const display_recipient_user_schema = z.object({
    id: z.number(),
    email: z.string(),
    full_name: z.string(),
});

const server_message_base_schema = {
    id: z.number(),
    sender_id: z.number(),
    sender_full_name: z.string(),
    sender_email: z.string(),
    // Null when the sender uses the default avatar and the client
    // can compute it; absent for some inaccessible users.
    avatar_url: z.nullish(z.string()),
    timestamp: z.number(),
    content: z.string(),
    is_me_message: z.boolean(),
    reactions: z.array(server_reaction_schema),
    submessages: z.array(submessage_schema),
    // When the content was last edited, and when the message last
    // moved to another channel or topic. From feature level 365;
    // before, last_edit_timestamp was also set by moves, and
    // last_moved_timestamp was not sent.
    last_edit_timestamp: z.optional(z.number()),
    last_moved_timestamp: z.optional(z.number()),
    // The message's edits and moves, newest first.
    edit_history: z.optional(z.array(z.object({prev_stream: z.optional(z.number())}))),
};

export const server_message_schema = z.discriminatedUnion("type", [
    z.object({
        ...server_message_base_schema,
        type: z.literal("stream"),
        stream_id: z.number(),
        // The topic. The server still calls it "subject" here.
        subject: z.string(),
        topic_links: z.optional(z.array(topic_link_schema)),
    }),
    z.object({
        ...server_message_base_schema,
        type: z.literal("private"),
        display_recipient: z.array(display_recipient_user_schema),
    }),
]);
export type ServerMessage = z.infer<typeof server_message_schema>;

// GET /messages adds the current user's flags to each message, and
// for a search, the content and topic as HTML with the matches
// highlighted.
export const fetched_message_schema = z.intersection(
    server_message_schema,
    z.object({
        flags: z.array(z.string()),
        match_content: z.optional(z.string()),
        match_subject: z.optional(z.string()),
    }),
);
export type FetchedMessage = z.infer<typeof fetched_message_schema>;
