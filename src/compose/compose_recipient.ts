// Recipients of the compose box, as in zulip/zulip's
// web/src/compose_state.ts and narrow_state.set_compose_defaults
// (Apache-2.0).

import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {get_channel_info} from "../state/channel_info.ts";
import type {AppState} from "../state/types.ts";
import {lower_same} from "../util.ts";

// Where the message in the compose box goes. The user edits it in
// the compose box, independently of the narrow.
export type ComposeRecipient =
    // channel_id is undefined until the user picks a channel.
    | {kind: "channel"; channel_id: number | undefined; topic: string}
    | {kind: "dm"; user_ids: number[]};

export type ComposeDefaults = {
    channel_id?: number;
    topic?: string;
    user_ids?: number[];
};

// As Zulip's narrow_state.set_compose_defaults: the channel, topic
// or direct message recipients that the narrow names, where the
// state knows them.
export function narrow_compose_defaults(
    narrow: Narrow | undefined,
    state: Pick<AppState, "channels" | "unsubscribed_channels" | "users">,
): ComposeDefaults {
    if (narrow === undefined || narrow.kind === "combined_feed") {
        return {};
    }
    if (narrow.kind === "filter") {
        return filter_compose_defaults(narrow.terms, state);
    }
    if (narrow.kind === "dm") {
        return narrow.user_ids.every((user_id) => state.users[user_id] !== undefined)
            ? {user_ids: [...narrow.user_ids]}
            : {};
    }
    if (narrow?.kind !== "channel" && narrow?.kind !== "topic") {
        return {};
    }
    const defaults: ComposeDefaults = {};
    if (get_channel_info(state, narrow.channel_id) !== undefined) {
        defaults.channel_id = narrow.channel_id;
    }
    if (narrow.kind === "topic") {
        defaults.topic = narrow.topic;
    }
    return defaults;
}

// A search names a channel, topic or conversation when it has just
// one such term that is not negated, as narrow_state.stream_id,
// topic and pm_ids_string.
function filter_compose_defaults(
    terms: readonly NarrowCanonicalTerm[],
    state: Pick<AppState, "channels" | "unsubscribed_channels" | "users">,
): ComposeDefaults {
    // The term with this operator, if the search has just one, and
    // not negated.
    const only = (operator: NarrowCanonicalTerm["operator"]): NarrowCanonicalTerm | undefined => {
        const matching = terms.filter((term) => term.operator === operator);
        const [term] = matching;
        return matching.length === 1 && term !== undefined && !term.negated ? term : undefined;
    };
    const dm = only("dm");
    if (dm?.operator === "dm") {
        return dm.operand.every((user_id) => state.users[user_id] !== undefined)
            ? {user_ids: [...dm.operand]}
            : {};
    }
    const defaults: ComposeDefaults = {};
    const channel = only("channel");
    if (channel?.operator === "channel" && get_channel_info(state, channel.operand) !== undefined) {
        defaults.channel_id = channel.operand;
    }
    const topic = only("topic");
    if (topic?.operator === "topic") {
        defaults.topic = topic.operand;
    }
    return defaults;
}

function same_user_ids(a: readonly number[], b: readonly number[]): boolean {
    const a_set = new Set(a);
    const b_set = new Set(b);
    return a_set.size === b_set.size && a_set.isSubsetOf(b_set);
}

// As Zulip's util.same_recipient: topics compare without case, and
// direct message recipients in any order.
export function same_recipient(a: ComposeRecipient, b: ComposeRecipient): boolean {
    if (a.kind === "channel" && b.kind === "channel") {
        return a.channel_id === b.channel_id && lower_same(a.topic, b.topic);
    }
    if (a.kind === "dm" && b.kind === "dm") {
        return same_user_ids(a.user_ids, b.user_ids);
    }
    return false;
}

// As compose_actions' same_recipient_as_before, which compares
// topics exactly.
export function same_recipient_exactly(a: ComposeRecipient, b: ComposeRecipient): boolean {
    if (a.kind === "channel" && b.kind === "channel") {
        return a.channel_id === b.channel_id && a.topic === b.topic;
    }
    return a.kind === "dm" && b.kind === "dm" && same_user_ids(a.user_ids, b.user_ids);
}
