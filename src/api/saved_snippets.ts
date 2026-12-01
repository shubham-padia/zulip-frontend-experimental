// The current user's saved snippets. See
// https://zulip.com/api/create-saved-snippet,
// https://zulip.com/api/edit-saved-snippet and
// https://zulip.com/api/delete-saved-snippet. The server's
// saved_snippets events then update the state.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

export async function create_saved_snippet(
    account: Account,
    snippet: {title: string; content: string},
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/saved_snippets",
        params: snippet,
        schema: z.object({saved_snippet_id: z.number()}),
        ...(signal !== undefined && {signal}),
    });
}

export async function edit_saved_snippet(
    account: Account,
    saved_snippet_id: number,
    snippet: {title: string; content: string},
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: `/saved_snippets/${saved_snippet_id}`,
        params: snippet,
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

export async function delete_saved_snippet(
    account: Account,
    saved_snippet_id: number,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/saved_snippets/${saved_snippet_id}`,
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}
