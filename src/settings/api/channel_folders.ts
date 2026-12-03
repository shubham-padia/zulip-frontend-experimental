// The organization's channel folders and their requests. See
// https://zulip.com/api/get-channel-folders and the endpoints after
// it.

import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {api_request} from "../../api/client.ts";
import type {SettingsData} from "../settings_data.ts";
import {read_setting} from "../settings_data.ts";

// From feature level 414, folders have an order, which PATCH
// /channel_folders changes; before, they came in id order.
export const channel_folder_order_feature_level = 414;

const channel_folder_schema = z.object({
    id: z.number(),
    name: z.string(),
    description: z.string(),
    rendered_description: z.string(),
    order: z.optional(z.number()),
    is_archived: z.boolean(),
});
export type ChannelFolderSettings = z.infer<typeof channel_folder_schema>;

// Undefined for a server without channel folders, from before
// feature level 389. Archived folders included; in display order.
export function read_channel_folders(data: SettingsData): ChannelFolderSettings[] | undefined {
    const folders = read_setting(data, "channel_folders", z.array(channel_folder_schema));
    return folders?.toSorted((a, b) => (a.order ?? a.id) - (b.order ?? b.id) || a.id - b.id);
}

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
