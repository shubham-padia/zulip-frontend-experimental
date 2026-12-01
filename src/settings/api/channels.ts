// Every channel the user can see, subscribed or not, from the
// register response's "streams", for the default channels and
// channel folders settings. See https://zulip.com/api/get-streams.

import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {api_request} from "../../api/client.ts";
import type {SettingsData} from "../settings_data.ts";
import {read_setting} from "../settings_data.ts";

const settings_channel_schema = z.object({
    stream_id: z.number(),
    name: z.string(),
    invite_only: z.boolean(),
    is_web_public: z.boolean(),
    // With the archived_channels capability only; without it, the
    // server deletes archived channels from the list.
    is_archived: z.optional(z.boolean()),
    // From feature level 389.
    folder_id: z.optional(z.nullable(z.number())),
});
export type SettingsChannel = z.infer<typeof settings_channel_schema>;

function compare_names(a: {name: string}, b: {name: string}): number {
    return a.name.localeCompare(b.name, undefined, {sensitivity: "base"});
}

// By name, as the web app sorts them.
export function read_channels(data: SettingsData): SettingsChannel[] {
    const channels = read_setting(data, "streams", z.array(z.unknown())) ?? [];
    return channels
        .flatMap((channel) => {
            const parsed = settings_channel_schema.safeParse(channel);
            return parsed.success ? [parsed.data] : [];
        })
        .toSorted(compare_names);
}

export function read_default_channel_ids(data: SettingsData): number[] {
    return read_setting(data, "realm_default_streams", z.array(z.number())) ?? [];
}

export async function add_default_channel(account: Account, stream_id: number): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/default_streams",
        params: {stream_id},
        schema: z.object({}),
    });
}

export async function remove_default_channel(account: Account, stream_id: number): Promise<void> {
    await api_request({
        account,
        method: "DELETE",
        path: "/default_streams",
        params: {stream_id},
        schema: z.object({}),
    });
}

// Moves a channel into a folder, or out of any with null. See
// https://zulip.com/api/update-stream.
export async function set_channel_folder(
    account: Account,
    stream_id: number,
    folder_id: number | null,
): Promise<void> {
    await api_request({
        account,
        method: "PATCH",
        path: `/streams/${stream_id}`,
        params: {folder_id: JSON.stringify(folder_id)},
        schema: z.object({}),
    });
}
