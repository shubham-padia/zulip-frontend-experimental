// The Channels overlay's hash URLs, as zulip/zulip's web/src/
// hash_util.ts and hashchange.ts (Apache-2.0) read them, such as
// "#channels/all" or "#channels/42/Denmark".

import {createSignal} from "solid-js";

import {encode_hash_component} from "../narrow_url.ts";
import {is_numeric_string} from "../util.ts";

// Which channels the list shows: those the user is subscribed to,
// those they may subscribe to, or all they can see.
export type ChannelsTab = "subscribed" | "available" | "all";

// The tabs of a channel's settings.
export type ChannelSettingsTab = "general" | "personal" | "subscribers" | "permissions";

export const channel_settings_tabs: readonly ChannelSettingsTab[] = [
    "general",
    "personal",
    "subscribers",
    "permissions",
];

export type ChannelsRoute =
    | {kind: "list"; tab: ChannelsTab}
    // A channel's settings, beside the list. A URL without a known
    // tab shows "General", as the web app does.
    | {kind: "channel"; channel_id: number; tab: ChannelSettingsTab}
    // The form to create a channel, in a folder if the URL has one.
    | {kind: "new"; folder_id?: number};

// Undefined for a hash that is not the overlay's. Unknown sections
// show the subscribed channels, as the web app redirects them there.
export function parse_channels_hash(hash: string): ChannelsRoute | undefined {
    const [base, section, name, tab] = hash.replace(/^#/, "").split("/", 4);
    // Links from before channels were renamed use "#streams".
    if (base !== "channels" && base !== "streams") {
        return undefined;
    }
    switch (section) {
        case "available":
        case "all":
            return {kind: "list", tab: section};
        case "new":
            return {kind: "new"};
        // As the web app, only for a new channel.
        case "folders":
            if (name !== undefined && is_numeric_string(name) && tab === "new") {
                return {kind: "new", folder_id: Number.parseInt(name, 10)};
            }
            break;
    }
    if (section !== undefined && is_numeric_string(section)) {
        return {
            kind: "channel",
            channel_id: Number.parseInt(section, 10),
            tab: channel_settings_tabs.find((known) => known === tab) ?? "general",
        };
    }
    return {kind: "list", tab: "subscribed"};
}

export function channels_settings_section_url(tab: ChannelsTab): string {
    return `#channels/${tab}`;
}

export const new_channel_hash = "#channels/new";

export function new_channel_in_folder_hash(folder_id: number): string {
    return `#channels/folders/${folder_id}/new`;
}

export function channels_settings_edit_url(
    channel: {stream_id: number; name: string},
    tab: ChannelSettingsTab,
): string {
    return `#channels/${channel.stream_id}/${encode_hash_component(channel.name)}/${tab}`;
}

// Which folder's channels the list shows, as the web app's folder
// filter: any folder, channels in no folder, or a folder's id.
export type FolderFilter = "any" | "uncategorized" | number;

// A folder filter for the list to take, such as from a channel
// folder's menu in the left sidebar, as the web app's
// stream_settings_ui.launch takes a folder_id.
const [folder_filter_request, set_folder_filter_request] = createSignal<
    {folder: FolderFilter} | undefined
>(undefined);

export {folder_filter_request};

export function request_folder_filter(folder: FolderFilter): void {
    set_folder_filter_request({folder});
}

export function clear_folder_filter_request(): void {
    set_folder_filter_request(undefined);
}
