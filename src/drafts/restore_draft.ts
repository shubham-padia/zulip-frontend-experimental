// Going on with a draft in the message box, as zulip/zulip's
// drafts_overlay_ui.restore_draft (Apache-2.0).

import {compose_drafts} from "../compose/compose_drafts.ts";
import {compose_controller, draft_compose_options} from "../compose/compose_state.ts";
import type {Narrow} from "../narrow_url.ts";
import {leave_card_view} from "../routing/history_depth.ts";
import {open_narrow} from "../routing/open_view.ts";
import {find_channel} from "../state/channel_info.ts";
import {can_use_empty_topic} from "../state/topics_policy.ts";
import type {AppState} from "../state/types.ts";

import {restorable_user_ids, restore_narrow} from "./drafts_data.ts";

// Goes to the draft's conversation, or else to the previous view, and
// opens the box with the draft.
export function restore_draft(
    state: AppState,
    draft_id: string,
    previous_narrow: Narrow | undefined,
): void {
    const draft = compose_drafts(state).get(draft_id);
    if (draft === undefined) {
        return;
    }
    const narrow =
        restore_narrow(draft, (channel_id) =>
            can_use_empty_topic(state, find_channel(state, channel_id)),
        ) ?? previous_narrow;
    // The conversation shows a message that is being sent. The box could
    // send it a second time.
    if (!draft.is_sending_saving) {
        const compose = compose_controller(state);
        const options = draft_compose_options(
            draft_id,
            draft.kind === "channel"
                ? draft
                : {...draft, user_ids: restorable_user_ids(draft.user_ids, state)},
        );
        const field = compose.start(options, narrow);
        if (field !== undefined) {
            compose.request_when_shown({kind: "focus", field});
        }
    }
    if (narrow === undefined) {
        leave_card_view();
    } else {
        open_narrow(state, narrow);
    }
}
