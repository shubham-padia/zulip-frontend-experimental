// The organization's channel folders, as zulip/zulip's web/src/
// channel_folders.ts (Apache-2.0).

import {get_unsorted_subs} from "./channel_info.ts";
import type {AppState, ChannelFolder} from "./types.ts";

type FoldersState = Pick<AppState, "channel_folders">;

export function get_channel_folders(state: FoldersState): ChannelFolder[] {
    return Object.values(state.channel_folders)
        .filter((folder) => !folder.is_archived)
        .toSorted((a, b) => a.order - b.order);
}

// The folders that hold a channel the user can see.
export function get_folders_with_accessible_channels(
    state: FoldersState &
        Pick<AppState, "channels" | "unsubscribed_channels" | "archived_channels">,
): ChannelFolder[] {
    const folder_ids = new Set(get_unsorted_subs(state).map((channel) => channel.folder_id));
    return get_channel_folders(state).filter((folder) => folder_ids.has(folder.id));
}
