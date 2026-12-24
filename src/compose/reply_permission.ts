// Whether the user may reply where the closed compose box's reply
// button would, as zulip/zulip's web/src/compose_closed_ui.ts
// update_reply_button_state (Apache-2.0).

import {$t} from "../i18n.ts";
import {narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {find_channel} from "../state/channel_info.ts";
import {can_post_messages_in_channel} from "../state/message_permissions.ts";
import type {AppState} from "../state/types.ts";

import {check_dm_permissions_and_get_error_string} from "./compose_validate.ts";

// Why the user may not write to the narrow's topic or direct message
// conversation, or undefined where they may, or where it is in
// neither. In a channel with no topic, the user can still pick
// another channel.
export function reply_blocked_reason(
    narrow: Narrow | undefined,
    state: AppState,
): string | undefined {
    // Spectators are asked to log in instead.
    if (state.is_spectator) {
        return undefined;
    }
    const {channel_id, topic, user_ids} = narrow_place(narrow);
    if (user_ids !== undefined) {
        return check_dm_permissions_and_get_error_string(user_ids, state);
    }
    if (channel_id === undefined || topic === undefined) {
        return undefined;
    }
    const channel = find_channel(state, channel_id);
    return channel === undefined ||
        (!channel.is_archived && can_post_messages_in_channel(state, channel))
        ? undefined
        : $t({defaultMessage: "You do not have permission to post in this channel."});
}

// Whether the narrow is in a topic that the user may not write to.
export function is_topic_reply_blocked(narrow: Narrow | undefined, state: AppState): boolean {
    return (
        narrow_place(narrow).topic !== undefined &&
        reply_blocked_reason(narrow, state) !== undefined
    );
}
