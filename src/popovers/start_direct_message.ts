// Starting a direct message to a user from their card or profile, as
// zulip/zulip's user_card_popover.ts (Apache-2.0), or to several.

import {compose_controller} from "../compose/compose_state.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {close_overlay} from "../routing/history_depth.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState} from "../state/types.ts";

export function user_dm_hash(state: AppState, user_id: number): string {
    return narrow_to_hash({kind: "dm", user_ids: [user_id]}, make_narrow_url_context(state));
}

// Zulip's sender narrow, whose slug is the DM narrow's.
export function sent_by_hash(dm_hash: string): string {
    return dm_hash.replace(/^#narrow\/dm\//, "#narrow/sender/");
}

// As the web app, the compose box opens to the users, without leaving
// the view. A view without the box goes to the conversation, whose
// box opens.
export async function start_direct_message(state: AppState, user_ids: number[]): Promise<void> {
    const hash = narrow_to_hash({kind: "dm", user_ids}, make_narrow_url_context(state));
    const overlay_closed = close_overlay();
    if (overlay_closed !== undefined) {
        await overlay_closed;
    }
    const started = compose_controller(state).request({
        kind: "start",
        options: {message_type: "dm", trigger: "user_card", user_ids},
    });
    if (!started) {
        window.location.hash = hash;
    }
}
