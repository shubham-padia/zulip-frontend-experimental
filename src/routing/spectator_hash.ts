// Which URLs show something to a spectator, as zulip/zulip's
// hash_parser.is_spectator_compatible, and what happens at the
// others, as its hashchange.ts (Apache-2.0).

import {is_help_hash} from "../help/help_hash.ts";
import {open_login_prompt} from "../login/login_prompt.ts";
import type {NarrowCanonicalTerm, NarrowOperator} from "../narrow_terms.ts";
import {parse_channel_topic_list_hash, parse_narrow_terms} from "../narrow_url.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState} from "../state/types.ts";

const public_operators = new Set<NarrowOperator>([
    "channels",
    "channel",
    "date",
    "topic",
    "sender",
    "has",
    "search",
    "near",
    "id",
    "with",
]);

const public_hashes = new Set([
    "",
    "#",
    "#recent",
    "#recent_topics",
    "#feed",
    "#all_messages",
    "#narrow",
]);

// "private" for a conversation that not everyone may read, and
// "account" for what is somebody's own, such as their settings.
export type SpectatorAccess = "public" | "private" | "account";

function term_access(term: NarrowCanonicalTerm, state: AppState): SpectatorAccess {
    if (term.operator === "channel" && state.channels[term.operand] === undefined) {
        return "private";
    }
    if (term.operator === "dm" || term.operator === "dm-including") {
        return "private";
    }
    return public_operators.has(term.operator) ||
        (term.operator === "is" && term.operand === "resolved")
        ? "public"
        : "account";
}

export function spectator_access(hash: string, state: AppState): SpectatorAccess {
    if (public_hashes.has(hash) || is_help_hash(hash)) {
        return "public";
    }
    const context = make_narrow_url_context(state);
    const topic_list = parse_channel_topic_list_hash(hash, context);
    if (topic_list !== undefined) {
        const {channel_id} = topic_list;
        return channel_id !== undefined && state.channels[channel_id] !== undefined
            ? "public"
            : "private";
    }
    const accesses = parse_narrow_terms(hash, context)?.map((term) => term_access(term, state));
    if (accesses === undefined) {
        // A link to a channel or user that the spectator cannot see
        // does not parse.
        return hash.startsWith("#narrow/") ? "private" : "account";
    }
    return accesses.find((access) => access !== "public") ?? "public";
}

// Keeps a spectator on what they may see: another URL opens the
// dialog that asks them to log in, over the view that they were at.
// It must start before the views do, so that its listener is the
// first to see a new URL, and theirs read the one it put back.
export function guard_spectator_hash(state: AppState, signal: AbortSignal): void {
    let public_hash = "";
    const guard = (): void => {
        const {hash} = window.location;
        const access = spectator_access(hash, state);
        if (access === "public") {
            public_hash = hash;
            return;
        }
        window.history.replaceState(
            window.history.state,
            "",
            public_hash === "" ? window.location.pathname + window.location.search : public_hash,
        );
        open_login_prompt({hash, is_private_conversation: access === "private"});
    };
    guard();
    window.addEventListener("hashchange", guard, {signal});
}
