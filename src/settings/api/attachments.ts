// The current user's uploaded files. See
// https://zulip.com/api/get-attachments and
// https://zulip.com/api/remove-attachment.

import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {api_request} from "../../api/client.ts";

export const attachment_schema = z.object({
    id: z.number(),
    name: z.string(),
    path_id: z.string(),
    size: z.number(),
    // Seconds since the epoch; milliseconds before feature level 443.
    create_time: z.number(),
    // From feature level 472; before, messages held {id, date_sent}.
    message_ids: z.optional(z.array(z.number())),
    messages: z.optional(z.array(z.object({id: z.number()}))),
});
export type ServerAttachment = z.infer<typeof attachment_schema>;

const attachments_response_schema = z.object({
    attachments: z.array(attachment_schema),
    // The total size of the organization's uploads, in bytes.
    upload_space_used: z.number(),
});

export async function get_attachments(
    account: Account,
    signal?: AbortSignal,
): Promise<z.infer<typeof attachments_response_schema>> {
    return api_request({
        account,
        method: "GET",
        path: "/attachments",
        schema: attachments_response_schema,
        ...(signal !== undefined && {signal}),
    });
}

export async function delete_attachment(account: Account, attachment_id: number): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: `/attachments/${attachment_id}`,
        schema: z.object({}),
    });
}
