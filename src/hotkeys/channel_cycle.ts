// Where Shift+A and Shift+D go: the channel before or after the
// current one in the left sidebar, as zulip/zulip's
// web/src/topic_generator.ts get_prev_stream and get_next_stream
// (Apache-2.0).

import {sort_channel_sections} from "../left_sidebar/channel_sort.ts";
import type {Narrow} from "../narrow_url.ts";

type SortState = Parameters<typeof sort_channel_sections>[0];

// The narrow's channel, as Zulip's narrow_state.stream_id: that of a
// channel or topic view, or of a search for one channel.
export function narrow_channel_id(narrow: Narrow | undefined): number | undefined {
    if (narrow?.kind === "channel" || narrow?.kind === "topic") {
        return narrow.channel_id;
    }
    if (narrow?.kind !== "filter") {
        return undefined;
    }
    const channel_ids: number[] = [];
    for (const term of narrow.terms) {
        if (term.operator === "channel" && !term.negated) {
            channel_ids.push(term.operand);
        }
    }
    return channel_ids.length === 1 ? channel_ids[0] : undefined;
}

// The channel before (-1) or after (1) a channel in the sidebar's
// order, wrapping around. A channel not in the sidebar is followed
// by the first one, and preceded by the last one.
export function adjacent_channel_id(
    state: SortState,
    channel_id: number,
    direction: 1 | -1,
): number | undefined {
    const channel_ids = sort_channel_sections(state)
        .flatMap((section) => [
            ...section.channels,
            ...section.muted_channels,
            ...section.inactive_channels,
        ])
        .map((channel) => channel.stream_id);
    const index = channel_ids.indexOf(channel_id);
    if (direction === 1) {
        return channel_ids[index === -1 || index === channel_ids.length - 1 ? 0 : index + 1];
    }
    return channel_ids[index <= 0 ? channel_ids.length - 1 : index - 1];
}
