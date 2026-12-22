// The channels the Channels overlay lists, as zulip/zulip's web/src/
// stream_settings_ui.ts (Apache-2.0) filters and sorts them.

import {find_channel, is_subscribed_to} from "../state/channel_info.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";
import {strcmp} from "../typeahead/typeahead.ts";

import {can_toggle_subscription} from "./channel_permissions.ts";
import type {ChannelsRoute, ChannelsTab, FolderFilter} from "./channels_route.ts";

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
// sorted by name or as asked. Channels in always_show are listed on
// any tab.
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
            !in_folder(channel) ||
            !in_archived_filter(channel, archived) ||
            !(
                in_tab(state, channel, options.tab) ||
                options.always_show?.has(channel.stream_id) === true
            )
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

// Which list the overlay shows.
export type ShownList = {
    tab: ChannelsTab;
    // The channel whose settings are open beside it.
    channel_id: number | undefined;
    subscribed_ids: ReadonlySet<number>;
    // Channels the user subscribed to or left since the tab opened.
    // As stream_ui_updates.update_stream_row_in_settings_tab, they
    // stay in the list, so that rows do not move under the pointer,
    // unless the user could not undo it.
    kept_ids: ReadonlySet<number>;
};

function shown_tab(
    route: ChannelsRoute,
    subscribed_ids: ReadonlySet<number>,
    previous: ShownList | undefined,
): ChannelsTab {
    if (route.kind === "list") {
        return route.tab;
    }
    // The web app shows the form only to users who may create
    // channels, and the subscribed channels to the rest.
    if (route.kind === "new") {
        return "subscribed";
    }
    // Choosing a row keeps the list it is in, and so does subscribing
    // to the open channel or leaving it.
    const is_subscribed = subscribed_ids.has(route.channel_id);
    if (
        previous !== undefined &&
        (previous.tab === "all" ||
            previous.channel_id === route.channel_id ||
            previous.kept_ids.has(route.channel_id) ||
            (previous.tab === "subscribed") === is_subscribed)
    ) {
        return previous.tab;
    }
    // A link to a channel's settings shows it among the subscribed
    // channels, or among all channels, as the web app does.
    return is_subscribed ? "subscribed" : "all";
}

export function next_shown_list(
    state: BrowseState,
    route: ChannelsRoute,
    previous: ShownList | undefined,
): ShownList {
    const subscribed_ids = new Set(
        [...Object.keys(state.channels), ...Object.keys(state.archived_channels)]
            .map(Number)
            .filter((channel_id) => is_subscribed_to(state, channel_id)),
    );
    const tab = shown_tab(route, subscribed_ids, previous);
    const kept_ids = new Set<number>();
    if (previous?.tab === tab) {
        const changed_ids = subscribed_ids.symmetricDifference(previous.subscribed_ids);
        for (const channel_id of [...previous.kept_ids, ...changed_ids]) {
            const channel = find_channel(state, channel_id);
            if (
                channel !== undefined &&
                !is_current_user_guest(state) &&
                can_toggle_subscription(state, channel)
            ) {
                kept_ids.add(channel_id);
            }
        }
    }
    return {
        tab,
        channel_id: route.kind === "channel" ? route.channel_id : undefined,
        subscribed_ids,
        kept_ids,
    };
}
