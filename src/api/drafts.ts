// Drafts synced to the server, for users with the
// enable_drafts_synchronization setting. See
// https://zulip.com/api/create-drafts.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

// A draft as the server has it: "stream" with the channel's id in
// `to`, "private" with the recipients' ids, or "" for a draft with
// no recipient yet.
export const server_draft_schema = z.object({
    id: z.number(),
    type: z.enum(["stream", "private", ""]),
    to: z.array(z.number()),
    topic: z.string(),
    content: z.string(),
    // Seconds since the epoch.
    timestamp: z.number(),
});
export type ServerDraft = z.infer<typeof server_draft_schema>;

// A draft to send: the server picks its id.
export type ServerDraftData = Omit<ServerDraft, "id">;

// Returns the new drafts' ids, in order.
export async function create_drafts(
    account: Account,
    drafts: ServerDraftData[],
    signal?: AbortSignal,
): Promise<number[]> {
    const response = await api_request({
        account,
        method: "POST",
        path: "/drafts",
        params: {drafts},
        schema: z.object({ids: z.array(z.number())}),
        ...(signal !== undefined && {signal}),
    });
    return response.ids;
}

export async function edit_draft(
    account: Account,
    draft_id: number,
    draft: ServerDraftData,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: `/drafts/${draft_id}`,
        params: {draft},
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

export async function delete_draft(
    account: Account,
    draft_id: number,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/drafts/${draft_id}`,
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}
