import "../rendered_markdown/rendered_markdown.css";

import type {JSX} from "@solidjs/web";
import {createMemo} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {postprocess_content} from "../rendered_markdown/postprocess_content.ts";
import {
    content_show_guest_indicator,
    content_user_group,
} from "../rendered_markdown/rendered_content.tsx";
import {image_preview_settings} from "../rendered_markdown/thumbnail.ts";
import {use_app} from "../state/app_context.ts";
import {get_any_channel, subscribed_channel_color} from "../state/channel_info.ts";

// A channel's server-rendered description, through the same
// post-processing as message content.
export function ChannelDescription(props: {
    rendered_description: string;
    class: string;
}): JSX.Element {
    const {state} = use_app();
    const element = createMemo(() => {
        const {fragment} = postprocess_content(props.rendered_description, {
            current_user_id: state.current_user_id,
            is_stream_wildcard_mentioned: false,
            is_topic_wildcard_mentioned: false,
            user_full_name: (user_id) => state.users[user_id]?.full_name,
            show_guest_indicator: (user_id) => content_show_guest_indicator(user_id, state),
            user_group: (group_id) => content_user_group(group_id, state),
            channel_name: (channel_id) => get_any_channel(state, channel_id)?.name,
            channel_color: (channel_id) =>
                vivid_channel_color(subscribed_channel_color(state, channel_id)),
            empty_topic_display_name: state.realm.realm_empty_topic_display_name,
            twenty_four_hour_time: state.user_settings.twenty_four_hour_time,
            image_previews: image_preview_settings(state.settings_data),
            emojiset: state.user_settings.emojiset,
        });
        const description = document.createElement("div");
        description.className = `${props.class} rendered-markdown`;
        description.append(fragment);
        return description;
    });
    return <>{element()}</>;
}
