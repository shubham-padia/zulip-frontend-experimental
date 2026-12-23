// The channel, topic and direct message recipients that a view is
// about, as zulip/zulip's web/src/narrow_state.ts stream_id, topic
// and pm_ids (Apache-2.0). A search counts, such as one for a word
// in a channel, where it has just one such term that is not negated.

import type {NarrowCanonicalTerm} from "./narrow_terms.ts";
import type {Narrow} from "./narrow_url.ts";

export type NarrowPlace = {
    channel_id?: number;
    topic?: string;
    // As in a direct message narrow.
    user_ids?: readonly number[];
};

function search_place(terms: readonly NarrowCanonicalTerm[]): NarrowPlace {
    const only = (operator: NarrowCanonicalTerm["operator"]): NarrowCanonicalTerm | undefined => {
        const matching = terms.filter((term) => term.operator === operator && !term.negated);
        return matching.length === 1 ? matching[0] : undefined;
    };
    const place: NarrowPlace = {};
    const channel = only("channel");
    if (channel?.operator === "channel") {
        place.channel_id = channel.operand;
    }
    const topic = only("topic");
    if (topic?.operator === "topic") {
        place.topic = topic.operand;
    }
    const dm = only("dm");
    if (dm?.operator === "dm") {
        place.user_ids = dm.operand;
    }
    return place;
}

export function narrow_place(narrow: Narrow | undefined): NarrowPlace {
    switch (narrow?.kind) {
        case "channel":
            return {channel_id: narrow.channel_id};
        case "topic":
            return {channel_id: narrow.channel_id, topic: narrow.topic};
        case "dm":
            return {user_ids: narrow.user_ids};
        case "filter":
            return search_place(narrow.terms);
        default:
            return {};
    }
}

export function is_dm_feed(narrow: Narrow | undefined): boolean {
    if (narrow?.kind !== "filter" || narrow.terms.length !== 1) {
        return false;
    }
    const [term] = narrow.terms;
    return term?.operator === "is" && term.operand === "dm" && !term.negated;
}

// Whether the narrow shows one conversation: a topic or a direct
// message conversation. The title above the feed names it, so the
// feed itself does not.
export function is_conversation_view(narrow: Narrow): boolean {
    return narrow.kind === "topic" || narrow.kind === "dm";
}
