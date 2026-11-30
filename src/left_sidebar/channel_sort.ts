// The order of channels in the left sidebar, adapted from zulip/zulip's
// web/src/stream_list_sort.ts (Apache-2.0).

import type {Channel} from "../state/types.ts";

// Zulip compares channel names with the default locale's collation,
// which puts "apple" next to "Apple" rather than after "Zebra".
const collator = new Intl.Collator();

// Pinned channels come first, then the other channels. Within each
// group, muted channels come after unmuted ones, and channels are
// sorted by name.
export function sort_channels(channels: Channel[]): Channel[] {
    function group(channel: Channel): number {
        return (channel.pin_to_top ? 0 : 2) + (channel.is_muted ? 1 : 0);
    }
    return channels.toSorted((a, b) => group(a) - group(b) || collator.compare(a.name, b.name));
}
