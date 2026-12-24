// The organization's channel folders and their requests. See
// https://zulip.com/api/get-channel-folders and the endpoints after
// it.

import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {api_request} from "../../api/client.ts";

// The feature level that added channel folders.
export const channel_folders_feature_level = 389;
// From feature level 414, folders have an order, which PATCH
// /channel_folders changes; before, they came in id order.
export const channel_folder_order_feature_level = 414;

export async function create_channel_folder(
    account: Account,
    folder: {name: string; description: string},
): Promise<number> {
    const response = await api_request({
        account,
        method: "POST",
        path: "/channel_folders/create",
        params: folder,
        schema: z.object({channel_folder_id: z.number()}),
    });
    return response.channel_folder_id;
}

export async function update_channel_folder(
    account: Account,
    folder_id: number,
    changes: {name?: string; description?: string; is_archived?: boolean},
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: `/channel_folders/${folder_id}`,
        params: changes,
        schema: z.object({}),
    });
}

// Every folder's id, archived ones included, in the new order.
export async function reorder_channel_folders(account: Account, order: number[]): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: "/channel_folders",
        params: {order},
        schema: z.object({}),
    });
}
