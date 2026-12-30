// The channels to choose from in an open list, in the order of the left
// sidebar: pinned channels, folders and the others, and then those that
// the user is not subscribed to.

import {$t} from "../i18n.ts";
import {sort_channel_sections} from "../left_sidebar/channel_sort.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";

export type ChannelChoiceSection = {
    // The id of the sidebar's section, or "not_subscribed".
    id: string;
    title: string;
    channels: ChannelInfo[];
};

// Sections without any of the channels are left out. Channels that the
// user is not subscribed to keep the order they are given in.
export function get_channel_choice_sections(
    state: Pick<AppState, "channels" | "channel_folders" | "user_settings">,
    channels: readonly ChannelInfo[],
): ChannelChoiceSection[] {
    const offered = new Set(channels.map((channel) => channel.stream_id));
    const sections: ChannelChoiceSection[] = sort_channel_sections(state).map((section) => ({
        id: section.id,
        title: section.title,
        channels: [
            ...section.channels,
            ...section.muted_channels,
            ...section.inactive_channels,
        ].filter((channel) => offered.has(channel.stream_id)),
    }));
    sections.push({
        id: "not_subscribed",
        title: $t({defaultMessage: "Not subscribed"}),
        channels: channels.filter((channel) => state.channels[channel.stream_id] === undefined),
    });
    return sections.filter((section) => section.channels.length > 0);
}

// The channels whose name holds the query, as in the channel picker of
// the compose box.
export function filter_channel_choice_sections(
    sections: readonly ChannelChoiceSection[],
    query: string,
): ChannelChoiceSection[] {
    const cleaned = query.trim().toLowerCase();
    return sections
        .map((section) => ({
            ...section,
            channels: section.channels.filter((channel) =>
                channel.name.toLowerCase().includes(cleaned),
            ),
        }))
        .filter((section) => section.channels.length > 0);
}
