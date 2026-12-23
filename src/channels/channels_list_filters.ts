// What the list of the Channels overlay shows by folder and by whether
// channels are archived, as the web app's stream_settings_ui.ts.

import type {Accessor} from "solid-js";
import {createEffect, createMemo, createSignal, untrack} from "solid-js";

import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import type {ChannelFolder} from "../state/types.ts";

import type {ArchivedFilter} from "./browse_channels.ts";
import {in_archived_filter} from "./browse_channels.ts";
import type {FolderFilter} from "./channels_route.ts";
import {clear_folder_filter_request, folder_filter_request} from "./channels_route.ts";

export type ChannelListFilters = {
    folder: Accessor<FolderFilter>;
    set_folder: (folder: FolderFilter) => void;
    archived: Accessor<ArchivedFilter>;
    set_archived: (archived: ArchivedFilter) => void;
    has_archived_channels: Accessor<boolean>;
    // The folders to offer.
    folders: Accessor<ChannelFolder[]>;
    offers_uncategorized: Accessor<boolean>;
};

export function create_channel_list_filters(
    open_channel_id: Accessor<number | undefined>,
): ChannelListFilters {
    const {state} = use_app();
    // As the web app, the list opens on all folders, or on the
    // folder that a channel folder's menu asks for.
    const [folder, set_folder] = createSignal<FolderFilter>("any");
    createEffect(folder_filter_request, (request) => {
        if (request !== undefined) {
            set_folder(request.folder);
            clear_folder_filter_request();
        }
    });
    // As the web app, the list opens on the channels that are not
    // archived, and offers the filter only where some are.
    const [archived, set_archived] = createSignal<ArchivedFilter>("non_archived");
    const has_archived_channels = (): boolean => Object.keys(state.archived_channels).length > 0;
    createEffect(has_archived_channels, (has_archived) => {
        if (!has_archived) {
            set_archived("non_archived");
        }
    });
    // A link to a channel's settings shows it, as the web app's
    // show_right_section switches the filter to include it. Untracked:
    // only following a link switches it, not a change to the channel.
    createEffect(open_channel_id, (channel_id) => {
        untrack(() => {
            const channel = channel_id === undefined ? undefined : find_channel(state, channel_id);
            if (channel !== undefined && !in_archived_filter(channel, archived())) {
                set_archived(channel.is_archived ? "archived" : "non_archived");
            }
        });
    });
    // The folders to filter by, as the web app's
    // get_folder_filter_dropdown_options: those with a channel to show.
    const used_folder_ids = createMemo(
        () =>
            new Set(
                [
                    ...Object.values(state.channels),
                    ...Object.values(state.unsubscribed_channels),
                    ...Object.values(state.archived_channels),
                ].map((channel) => channel.folder_id),
            ),
    );
    const folders = createMemo(() =>
        Object.values(state.channel_folders)
            .filter(
                (each) =>
                    !each.is_archived && (used_folder_ids().has(each.id) || each.id === folder()),
            )
            .toSorted((a, b) => a.order - b.order),
    );
    const offers_uncategorized = (): boolean =>
        used_folder_ids().has(null) || folder() === "uncategorized";
    return {
        folder,
        set_folder,
        archived,
        set_archived,
        has_archived_channels,
        folders,
        offers_uncategorized,
    };
}
