// The sections and order of channels in the left sidebar, adapted
// from zulip/zulip's web/src/stream_list_sort.ts (Apache-2.0).

import {$t} from "../i18n.ts";
import type {AppState, Channel} from "../state/types.ts";
import {query_matches_string_in_any_order} from "../typeahead/typeahead.ts";

// Zulip compares channel names with the default locale's collation,
// which puts "apple" next to "Apple" rather than after "Zebra".
const collator = new Intl.Collator();

// With demote_inactive_streams set to automatic, inactive channels
// are demoted once the user has this many channels.
const AUTOMATIC_DEMOTION_MIN_CHANNELS = 20;

export type ChannelSection = {
    // "pinned", "normal", or a folder's id.
    id: string;
    title: string;
    // The channels shown at once, by name.
    channels: Channel[];
    // In sections other than pinned channels, muted and inactive
    // channels are shown only on request, after the others.
    muted_channels: Channel[];
    inactive_channels: Channel[];
};

type SortState = Pick<AppState, "channels" | "channel_folders" | "user_settings">;

// Separators that, like spaces, start a word in a channel's name.
function normalize(text: string): string {
    return text.replaceAll(/[:/_-]+/g, " ");
}

// Whether the search term matches the words of a name, in any
// order, as Zulip's left sidebar filter.
export function name_matches_search_term(name: string, search_term: string): boolean {
    return query_matches_string_in_any_order(normalize(search_term), normalize(name), " ");
}

// Whether the search term matches the title of a section, a folder or
// a view, as the web app's util.prefix_match, which takes several
// terms separated by commas.
export function title_matches_search_term(title: string, search_term: string): boolean {
    return search_term.split(",").some((term) => name_matches_search_term(title, term));
}

function by_name(a: Channel, b: Channel): number {
    return collator.compare(a.name, b.name);
}

// As stream_list_sort.has_recent_activity: whether a channel is shown
// with the active ones. Pinned channels always are, and so are those
// the user just subscribed to.
function is_shown_as_active(channel: Channel, demote_inactive: boolean): boolean {
    return (
        !demote_inactive ||
        channel.pin_to_top ||
        channel.is_recently_active ||
        channel.is_newly_subscribed
    );
}

function should_demote_inactive(state: SortState): boolean {
    switch (state.user_settings.demote_inactive_streams) {
        case "always":
            return true;
        case "never":
            return false;
    }
    return Object.keys(state.channels).length >= AUTOMATIC_DEMOTION_MIN_CHANNELS;
}

function new_section(id: string, title: string): ChannelSection {
    return {id, title, channels: [], muted_channels: [], inactive_channels: []};
}

function is_empty(section: ChannelSection): boolean {
    return (
        section.channels.length === 0 &&
        section.muted_channels.length === 0 &&
        section.inactive_channels.length === 0
    );
}

// The left sidebar's channel sections, in order: pinned channels,
// then channel folders that have active, unmuted channels, by the
// folders' order, then the other channels, then the remaining
// folders. Sections without channels are left out.
//
// search_term filters the channels by name. A channel whose name does
// not match is kept when has_matching_topic says that one of its
// shown topics matches, and every channel of a folder or section
// whose name matches is kept; "Channels" matches them all. In a
// search of all topics, only the topics count.
export function sort_channel_sections(
    state: SortState,
    search_term = "",
    has_matching_topic: (channel: Channel) => boolean = () => false,
    is_topic_search = false,
): ChannelSection[] {
    const pinned = new_section("pinned", $t({defaultMessage: "Pinned channels"}));
    const channels_title = $t({defaultMessage: "Channels"});
    const normal = new_section("normal", channels_title);
    const use_folders = state.user_settings.web_left_sidebar_show_channel_folders;
    const demote_inactive = should_demote_inactive(state);
    const folder_of = (channel: Channel): number | undefined =>
        use_folders &&
        channel.folder_id !== null &&
        state.channel_folders[channel.folder_id] !== undefined
            ? channel.folder_id
            : undefined;

    const all_channels = Object.values(state.channels);
    // As in Zulip, the other channels are "Other" beside other
    // sections.
    const other_title = $t({defaultMessage: "Other"});
    const unfiltered_title = all_channels.some(
        (channel) => channel.pin_to_top || folder_of(channel) !== undefined,
    )
        ? other_title
        : channels_title;
    const title_matches = (title: string): boolean =>
        search_term !== "" && title_matches_search_term(title, search_term);
    const matches = (channel: Channel): boolean => {
        if (is_topic_search) {
            return false;
        }
        if (
            search_term === "" ||
            title_matches(channels_title) ||
            name_matches_search_term(channel.name, search_term)
        ) {
            return true;
        }
        const folder_id = folder_of(channel);
        if (folder_id !== undefined && title_matches(state.channel_folders[folder_id]!.name)) {
            return true;
        }
        if (channel.pin_to_top) {
            return title_matches(pinned.title);
        }
        return folder_id === undefined && title_matches(unfiltered_title);
    };

    const folder_sections = new Map<number, ChannelSection>();
    for (const channel of all_channels) {
        if (!matches(channel) && !has_matching_topic(channel)) {
            continue;
        }
        if (channel.pin_to_top) {
            (channel.is_muted ? pinned.muted_channels : pinned.channels).push(channel);
            continue;
        }
        const folder_id = folder_of(channel);
        let section = normal;
        if (folder_id !== undefined) {
            let folder_section = folder_sections.get(folder_id);
            if (folder_section === undefined) {
                folder_section = new_section(
                    String(folder_id),
                    state.channel_folders[folder_id]!.name,
                );
                folder_sections.set(folder_id, folder_section);
            }
            section = folder_section;
        }
        if (!is_shown_as_active(channel, demote_inactive)) {
            section.inactive_channels.push(channel);
        } else if (channel.is_muted) {
            section.muted_channels.push(channel);
        } else {
            section.channels.push(channel);
        }
    }

    // While the filter leaves only these channels, they are "Channels",
    // unless the search is for "Other".
    if (
        !is_empty(pinned) ||
        folder_sections.size > 0 ||
        (unfiltered_title === other_title && title_matches(other_title))
    ) {
        normal.title = other_title;
    }

    const folder_order = (section: ChannelSection): number =>
        state.channel_folders[Number(section.id)]!.order;
    const folders = folder_sections
        .values()
        .toArray()
        .toSorted((a, b) => folder_order(a) - folder_order(b));
    const sections = [
        pinned,
        ...folders.filter((section) => section.channels.length > 0),
        normal,
        ...folders.filter((section) => section.channels.length === 0),
    ].filter((section) => !is_empty(section));
    for (const section of sections) {
        section.channels.sort(by_name);
        section.muted_channels.sort(by_name);
        section.inactive_channels.sort(by_name);
    }
    return sections;
}

// The folder of a section of a channel folder, for its menu.
export function folder_id_of(section: ChannelSection): number | undefined {
    return /^\d+$/.test(section.id) ? Number(section.id) : undefined;
}
