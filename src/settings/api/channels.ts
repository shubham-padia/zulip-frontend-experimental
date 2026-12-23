// Default channels and the channels in folders, for the
// organization's settings.

import * as z from "zod/mini";

import type {Account} from "../../api/client.ts";
import {api_request} from "../../api/client.ts";
import {plain_channels, plain_unsubscribed_channels} from "../../state/plain_state.ts";
import type {AppState, ChannelInfo} from "../../state/types.ts";
import type {SettingsData} from "../settings_data.ts";
import {read_setting} from "../settings_data.ts";

function compare_names(a: {name: string}, b: {name: string}): number {
    return a.name.localeCompare(b.name, undefined, {sensitivity: "base"});
}

// Every channel the user can see, subscribed or not, by name, as the
// web app sorts them.
export function channels_by_name(state: AppState): ChannelInfo[] {
    return [
        ...Object.values(plain_channels(state)),
        ...Object.values(plain_unsubscribed_channels(state)),
        ...Object.values(state.archived_channels),
    ].toSorted(compare_names);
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
