import type {Narrow} from "../narrow_url.ts";
import {open_channel_topic_list, open_narrow} from "../routing/open_view.ts";
import type {AppContextValue} from "../state/app_context.ts";
import {is_empty_topic_only_channel} from "../state/topics_policy.ts";
import {
    get_topics_with_unread_mentions,
    num_unread_for_topic,
    shared_unread_counts,
} from "../state/unread_counts.ts";
import {get_topic_visibility_policy} from "../state/user_topics.ts";
import {get_final_topic_display_name} from "../topics.ts";

import {channel_click_narrow} from "./channel_click.ts";
import {get_topic_list} from "./topic_list_data.ts";

// Opens what a click on the channel leads to, as the user's
// web_channel_default_view says.
export async function open_clicked_channel(
    channel_id: number,
    app: Pick<AppContextValue, "state" | "actions">,
    current_narrow: () => Narrow | undefined,
): Promise<void> {
    const {state, actions} = app;
    const {counts} = shared_unread_counts(state);
    const target = (): Narrow | "list_of_topics" | "fetch_topics" => {
        const channel = state.channels[channel_id];
        const topics = state.topics[channel_id] ?? [];
        return channel_click_narrow({
            channel_id,
            default_view: state.user_settings.web_channel_default_view,
            current_narrow: current_narrow(),
            is_empty_topic_only: is_empty_topic_only_channel(channel, state.realm),
            topics:
                topics.length === 0
                    ? undefined
                    : get_topic_list(topics, {
                          active_topic: undefined,
                          unread_count: (topic) =>
                              num_unread_for_topic(counts(), channel_id, topic),
                          visibility_policy: (topic) =>
                              get_topic_visibility_policy(state, channel_id, topic),
                          channel_is_muted: channel?.is_muted ?? false,
                          topics_with_unread_mentions: get_topics_with_unread_mentions(
                              state,
                              channel_id,
                          ),
                          zoomed: false,
                          search_term: "",
                          empty_topic_display_name: get_final_topic_display_name("", state.realm),
                      }).items,
        });
    };
    let narrow = target();
    if (narrow === "list_of_topics") {
        open_channel_topic_list(state, channel_id);
        return;
    }
    if (narrow === "fetch_topics") {
        try {
            await actions.refresh_topics(channel_id);
            narrow = target();
        } catch {
            // The channel feed still shows the channel.
            narrow = {kind: "channel", channel_id};
        }
        if (narrow === "fetch_topics" || narrow === "list_of_topics") {
            narrow = {kind: "channel", channel_id};
        }
    }
    open_narrow(state, narrow);
}
