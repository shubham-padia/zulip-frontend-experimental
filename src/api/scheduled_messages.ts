// Scheduled messages: messages the server sends later. See
// https://zulip.com/api/create-scheduled-message and the other
// scheduled message endpoints.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

// As register and scheduled_messages events give them. For a direct
// message, `to` is the other participants, or only the current user
// in a conversation with themselves.
export const server_scheduled_message_schema = z.intersection(
    z.object({
        scheduled_message_id: z.number(),
        content: z.string(),
        rendered_content: z.string(),
        // Seconds since the epoch.
        scheduled_delivery_timestamp: z.number(),
        // Whether the server tried to send it and could not.
        failed: z.boolean(),
    }),
    z.discriminatedUnion("type", [
        z.object({type: z.literal("private"), to: z.array(z.number())}),
        z.object({type: z.literal("stream"), to: z.number(), topic: z.string()}),
    ]),
);
export type ServerScheduledMessage = z.infer<typeof server_scheduled_message_schema>;

export type ScheduledMessageFields = {
    to: {type: "stream"; stream_id: number; topic: string} | {type: "private"; user_ids: number[]};
    content: string;
    // Seconds since the epoch.
    scheduled_delivery_timestamp: number;
};

function fields_params(fields: ScheduledMessageFields): Record<string, string | number | number[]> {
    return {
        ...(fields.to.type === "stream"
            ? {type: "stream", to: fields.to.stream_id, topic: fields.to.topic}
            : {type: "direct", to: fields.to.user_ids}),
        content: fields.content,
        scheduled_delivery_timestamp: fields.scheduled_delivery_timestamp,
    };
}

// Returns the new scheduled message's id. The server's
// scheduled_messages event adds it to the state.
export async function create_scheduled_message(
    account: Account,
    fields: ScheduledMessageFields,
    signal?: AbortSignal,
): Promise<number> {
    const response = await api_request({
        account,
        method: "POST",
        path: "/scheduled_messages",
        params: {...fields_params(fields), read_by_sender: true},
        schema: z.object({scheduled_message_id: z.number()}),
        ...(signal !== undefined && {signal}),
    });
    return response.scheduled_message_id;
}

// The server's scheduled_messages event changes it in the state.
export async function reschedule_message(
    account: Account,
    scheduled_message_id: number,
    scheduled_delivery_timestamp: number,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: `/scheduled_messages/${scheduled_message_id}`,
        params: {scheduled_delivery_timestamp},
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

export async function delete_scheduled_message(
    account: Account,
    scheduled_message_id: number,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/scheduled_messages/${scheduled_message_id}`,
        params: {},
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}
