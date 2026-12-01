// Message reminders: direct messages from Notification Bot that the
// server sends the user later, linking a message. See
// https://zulip.com/api/create-message-reminder and
// https://zulip.com/api/delete-reminder.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

// The register response's reminders and reminders events, from
// feature level 399, which also added DELETE /reminders/{id}.
export const REMINDERS_FEATURE_LEVEL = 399;
// POST /reminders takes a note from feature level 415.
export const REMINDER_NOTE_FEATURE_LEVEL = 415;

// As register and reminders events give them. The server's
// content links the message, and quotes the note.
export const server_reminder_schema = z.object({
    reminder_id: z.number(),
    content: z.string(),
    rendered_content: z.string(),
    // Seconds since the epoch.
    scheduled_delivery_timestamp: z.number(),
    // Whether the server tried to send it and could not.
    failed: z.boolean(),
    reminder_target_message_id: z.number(),
});
export type ServerReminder = z.infer<typeof server_reminder_schema>;

// Returns the new reminder's id. The server's reminders event adds
// it to the state. A note is sent only when there is one, since
// servers before REMINDER_NOTE_FEATURE_LEVEL do not take it.
export async function create_reminder(
    account: Account,
    fields: {message_id: number; scheduled_delivery_timestamp: number; note: string},
    signal?: AbortSignal,
): Promise<number> {
    const response = await api_request({
        account,
        method: "POST",
        path: "/reminders",
        params: {
            message_id: fields.message_id,
            scheduled_delivery_timestamp: fields.scheduled_delivery_timestamp,
            ...(fields.note !== "" && {note: fields.note}),
        },
        schema: z.object({reminder_id: z.number()}),
        ...(signal !== undefined && {signal}),
    });
    return response.reminder_id;
}

export async function delete_reminder(
    account: Account,
    reminder_id: number,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/reminders/${reminder_id}`,
        params: {},
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}
