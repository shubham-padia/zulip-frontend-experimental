// The order of channels in the left sidebar, adapted from zulip/zulip's
// web/src/stream_list_sort.ts (Apache-2.0).

import type {Channel} from "../state/types.ts";

// Zulip compares channel names with the default locale's collation,
// which puts "apple" next to "Apple" rather than after "Zebra".
const collator = new Intl.Collator();

export type ChannelSections = {
    pinned: Channel[];
    normal: Channel[];
};

// Pinned channels get their own section, above the other channels.
// Within each section, muted channels come after unmuted ones, and
// channels are sorted by name.
export function sort_channel_sections(channels: Channel[]): ChannelSections {
    const sorted = channels.toSorted(
        (a, b) => Number(a.is_muted) - Number(b.is_muted) || collator.compare(a.name, b.name),
    );
    return {
        pinned: sorted.filter((channel) => channel.pin_to_top),
        normal: sorted.filter((channel) => !channel.pin_to_top),
    };
}
