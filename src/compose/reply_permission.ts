// Whether the user may reply where the closed compose box's reply
// button would, as zulip/zulip's web/src/compose_closed_ui.ts
// update_reply_button_state (Apache-2.0).

import {$t} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import {find_channel} from "../state/channel_info.ts";
import {can_post_messages_in_channel} from "../state/message_permissions.ts";
import type {AppState} from "../state/types.ts";

import {dm_permission_error} from "./compose_validate.ts";

// Why the user may not write to the narrow's channel or direct
// message conversation, or undefined where they may, or where it
// names neither.
export function reply_blocked_reason(
    narrow: Narrow | undefined,
    state: AppState,
): string | undefined {
    // Spectators are asked to log in instead.
    if (state.is_spectator) {
        return undefined;
    }
    if (narrow?.kind === "dm") {
        return dm_permission_error(narrow.user_ids, state);
    }
    if (narrow?.kind !== "channel" && narrow?.kind !== "topic") {
        return undefined;
    }
    const channel = find_channel(state, narrow.channel_id);
    return channel === undefined ||
        (!channel.is_archived && can_post_messages_in_channel(state, channel))
        ? undefined
        : $t({defaultMessage: "You do not have permission to post in this channel."});
}
