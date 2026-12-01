// A view of a topic follows its messages when they move, as
// zulip/zulip's web/src/message_events.ts (Apache-2.0) renarrows:
// when the move takes the selected message and the messages after
// it, the view goes to their new topic, with the same message
// selected. It replaces the old view in the history when no
// messages stay behind.

import type {Narrow} from "../narrow_url.ts";
import type {MessagesMoved} from "../state/message_moves.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {AppState} from "../state/types.ts";

export function view_after_move(
    narrow: Narrow,
    state: Pick<AppState, "narrows">,
    selected_id: number | undefined,
    move: MessagesMoved,
): {narrow: Narrow; replace: boolean} | undefined {
    if (
        move.propagate_mode === "change_one" ||
        narrow.kind !== "topic" ||
        narrow.channel_id !== move.from.stream_id ||
        narrow.topic.toLowerCase() !== move.from.topic.toLowerCase() ||
        selected_id === undefined ||
        !move.message_ids.includes(selected_id)
    ) {
        return undefined;
    }
    const loaded = state.narrows[narrow_key(narrow)];
    const staying = (loaded?.message_ids ?? []).filter((id) => !move.message_ids.includes(id));
    const old_topic_empty =
        staying.length === 0 && loaded?.found_oldest === true && loaded.found_newest;
    return {
        narrow: {kind: "topic", channel_id: move.to.stream_id, topic: move.to.topic},
        replace: move.propagate_mode === "change_all" || old_topic_empty,
    };
}

// The message the next feed of a narrow opens at, as the web app's
// then_select_id.
let pending_selection: {key: string; message_id: number} | undefined;

export function select_when_opened(narrow: Narrow, message_id: number): void {
    pending_selection = {key: narrow_key(narrow), message_id};
}

// The message to open the narrow's feed at, once.
export function take_pending_selection(narrow: Narrow): number | undefined {
    const pending = pending_selection;
    pending_selection = undefined;
    return pending?.key === narrow_key(narrow) ? pending.message_id : undefined;
}
