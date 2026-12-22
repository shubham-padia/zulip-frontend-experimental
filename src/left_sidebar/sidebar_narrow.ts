// The channel and topic the left sidebar shows as current for a
// narrow, as zulip/zulip's stream_list.ts
// get_sidebar_stream_topic_info and narrow_state.topic()
// (Apache-2.0). Any narrow with a channel term counts, such as a
// channel with a date or a search, not only channel and topic views.

import type {Narrow} from "../narrow_url.ts";
import {narrow_to_terms} from "../narrow_url.ts";
import type {AppState} from "../state/types.ts";

import type {BuiltInView} from "./navigation_views.ts";

export type SidebarNarrow = {
    channel_id: number;
    // The topic, when the narrow has exactly one.
    topic: string | undefined;
};

// Negated terms do not count, and the channel must be one the
// sidebar lists.
export function sidebar_narrow(
    narrow: Narrow | undefined,
    state: Pick<AppState, "channels" | "current_user_id">,
): SidebarNarrow | undefined {
    if (narrow === undefined) {
        return undefined;
    }
    const terms = narrow_to_terms(narrow, state.current_user_id).filter((term) => !term.negated);
    const channel = terms.find((term) => term.operator === "channel");
    if (channel?.operator !== "channel" || state.channels[channel.operand] === undefined) {
        return undefined;
    }
    const topics = terms.filter((term) => term.operator === "topic");
    const [topic] = topics;
    return {
        channel_id: channel.operand,
        topic: topics.length === 1 && topic?.operator === "topic" ? topic.operand : undefined,
    };
}

// The view the left sidebar marks as current for a narrow, as the web
// app's left_sidebar_navigation_area.ts. As a channel, a view stays
// marked while the user searches in it, such as in the starred
// messages of a channel.
export function sidebar_narrow_view(
    narrow: Narrow,
    current_user_id: number,
): BuiltInView | undefined {
    if (narrow.kind === "my_reactions") {
        return "my_reactions";
    }
    const terms = narrow_to_terms(narrow, current_user_id).filter((term) => !term.negated);
    if (
        narrow.kind === "combined_feed" ||
        terms.find((term) => term.operator === "in")?.operand === "home"
    ) {
        return "combined_feed";
    }
    switch (terms.find((term) => term.operator === "is")?.operand) {
        case "starred":
            return "starred";
        case "mentioned":
            return "mentions";
    }
    return undefined;
}
