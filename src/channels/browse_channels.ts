// The channels the Channels overlay lists, as zulip/zulip's web/src/
// stream_settings_ui.ts (Apache-2.0) filters and sorts them.

import {is_subscribed_to} from "../state/channel_info.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";
import {strcmp} from "../typeahead/typeahead.ts";

import {can_toggle_subscription} from "./channel_permissions.ts";
import type {ChannelsTab, FolderFilter} from "./channels_route.ts";

type BrowseState = Pick<
    AppState,
    | "realm"
    | "current_user_id"
    | "users"
    | "user_groups"
    | "channels"
    | "unsubscribed_channels"
    | "archived_channels"
>;

// As Zulip's ARCHIVED_STATUS_FILTERS: which channels the list shows,
// by whether they are archived.
export type ArchivedFilter = "non_archived" | "archived" | "all";

// As Zulip's archived_status_filter_includes_channel.
export function in_archived_filter(channel: ChannelInfo, filter: ArchivedFilter): boolean {
    return filter === "all" || channel.is_archived === (filter === "archived");
}

// As the web app's stream_sorter_toggle: the order of the list.
export type ChannelSort = "name" | "subscribers" | "weekly_traffic";

// As stream_settings_data.sort_for_stream_settings: the largest
// first, then by name. Channels too new for an estimate of their
// traffic go after those with none, so that they are not mixed in.
function sort_compare(sort: ChannelSort): (a: ChannelInfo, b: ChannelInfo) => number {
    const by_name = (a: ChannelInfo, b: ChannelInfo): number => strcmp(a.name, b.name);
    const size = (channel: ChannelInfo): number =>
        sort === "subscribers"
            ? (channel.subscriber_count ?? 0)
            : (channel.stream_weekly_traffic ?? -1);
    return sort === "name" ? by_name : (a, b) => size(b) - size(a) || by_name(a, b);
}

function in_tab(state: BrowseState, channel: ChannelInfo, tab: ChannelsTab): boolean {
    const is_subscribed = is_subscribed_to(state, channel.stream_id);
    if (tab === "subscribed") {
        return is_subscribed;
    }
    // Channels the user may not subscribe to are only in "All".
    if (tab === "available") {
        return !is_subscribed && can_toggle_subscription(state, channel);
    }
    return true;
}

// The channels of a tab that match a filter, by name, of which
// comma-separated alternatives are any part. Channels whose name
// matches come first, then those whose description matches, each
// sorted by name or as asked. Channels in always_show stay listed, such as one
// the user just unsubscribed from, so that rows do not move under
// the pointer.
export function browse_channels(
    state: BrowseState,
    options: {
        tab: ChannelsTab;
        filter: string;
        folder?: FolderFilter;
        archived?: ArchivedFilter;
        always_show?: ReadonlySet<number>;
        sort?: ChannelSort;
    },
): ChannelInfo[] {
    const folder = options.folder ?? "any";
    const archived = options.archived ?? "non_archived";
    const in_folder = (channel: ChannelInfo): boolean =>
        folder === "any" ||
        (folder === "uncategorized" ? channel.folder_id === null : channel.folder_id === folder);
    const terms = options.filter
        .toLowerCase()
        .split(",")
        .map((term) => term.trim());
    const matches = (value: string): boolean =>
        terms.some((term) => value.toLowerCase().includes(term));
    const by_name: ChannelInfo[] = [];
    const by_description: ChannelInfo[] = [];
    for (const channel of [
        ...Object.values(state.channels),
        ...Object.values(state.unsubscribed_channels),
        ...Object.values(state.archived_channels),
    ]) {
        if (
            !(
                in_tab(state, channel, options.tab) &&
                in_folder(channel) &&
                in_archived_filter(channel, archived)
            ) &&
            options.always_show?.has(channel.stream_id) !== true
        ) {
            continue;
        }
        if (matches(channel.name)) {
            by_name.push(channel);
        } else if (matches(channel.description)) {
            by_description.push(channel);
        }
    }
    const compare = sort_compare(options.sort ?? "name");
    return [...by_name.toSorted(compare), ...by_description.toSorted(compare)];
}
