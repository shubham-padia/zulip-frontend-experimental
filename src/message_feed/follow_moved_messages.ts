// A view of a topic follows its messages when they move, as
// zulip/zulip's web/src/message_events.ts (Apache-2.0) renarrows:
// when the move takes the selected message and the messages after
// it, the view goes to their new topic, with the same message
// selected. It replaces the old view in the history when no
// messages stay behind. A search in the topic goes along too.

import {narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import type {MessagesMoved} from "../state/message_moves.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {AppState} from "../state/types.ts";
import {lower_same} from "../util.ts";

function narrow_in_topic(narrow: Narrow, to: MessagesMoved["to"]): Narrow {
    if (narrow.kind !== "filter") {
        return {kind: "topic", channel_id: to.stream_id, topic: to.topic};
    }
    return {
        kind: "filter",
        terms: narrow.terms.map((term) => {
            if (term.negated) {
                return term;
            }
            if (term.operator === "channel") {
                return {...term, operand: to.stream_id};
            }
            return term.operator === "topic" ? {...term, operand: to.topic} : term;
        }),
    };
}

export function view_after_move(
    narrow: Narrow,
    state: Pick<AppState, "narrows">,
    selected_id: number | undefined,
    move: MessagesMoved,
): {narrow: Narrow; replace: boolean} | undefined {
    const {channel_id, topic} = narrow_place(narrow);
    if (
        move.propagate_mode === "change_one" ||
        channel_id !== move.from.stream_id ||
        topic === undefined ||
        !lower_same(topic, move.from.topic) ||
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
        narrow: narrow_in_topic(narrow, move.to),
        replace: move.propagate_mode === "change_all" || old_topic_empty,
    };
}
