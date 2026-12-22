// Whether the user may hide or show a message's link previews, as
// zulip/zulip's popover_menus_data.can_toggle_link_previews and
// message_parser.message_has_link_preview (Apache-2.0).

import {is_user_muted} from "../muted_users.ts";
import type {AppState, Message} from "../state/types.ts";

// From feature level 510, the hide_link_previews message flag.
const hide_link_previews_feature_level = 510;

// Image previews are left out, since a message that is only an
// image's URL shows the preview alone, which hiding would blank. A
// video preview keeps its link. .vimeo-video is older markup, still
// in stored messages.
const link_preview_selector = ".message_embed, .youtube-video, .embed-video, .vimeo-video";

export function has_link_preview(content: string): boolean {
    // A template's content is inert: nothing in it loads or runs.
    const template = document.createElement("template");
    template.innerHTML = content;
    return template.content.querySelector(link_preview_selector) !== null;
}

export function can_toggle_link_previews(
    state: AppState,
    message: Message,
    // Whether the feed shows the message despite its muted sender.
    is_revealed: boolean,
): boolean {
    return (
        state.realm.zulip_feature_level >= hide_link_previews_feature_level &&
        !message.is_local_echo &&
        // A collapsed message, and one hidden for its muted sender,
        // show no content.
        !message.is_collapsed &&
        (is_revealed || !is_user_muted(state, message.sender_id)) &&
        has_link_preview(message.content)
    );
}
