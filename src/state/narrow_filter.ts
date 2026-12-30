// Which messages belong to a narrow, with the semantics of
// zulip/zulip's web/src/filter.ts (Apache-2.0), and the server
// narrow terms that fetch them.

import * as z from "zod/mini";

import type {NarrowTerm} from "../api/messages.ts";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_from_terms, narrow_to_terms} from "../narrow_url.ts";
import {sorted_other_user_ids} from "../people.ts";
import {is_resolved} from "../resolved_topic.ts";
import {array_compare, lower_same} from "../util.ts";

import {find_channel} from "./channel_info.ts";
import type {AppState, Message} from "./types.ts";
import {is_topic_followed, is_topic_visible_in_home} from "./user_topics.ts";

// Where a message is: enough to tell which narrows it belongs to.
export type MessagePlace =
    {type: "stream"; stream_id: number; topic: string} | {type: "private"; recipient_ids: number[]};

type FilterState = Pick<
    AppState,
    "channels" | "unsubscribed_channels" | "archived_channels" | "current_user_id" | "user_topics"
>;

export function narrow_terms(narrow: Narrow, current_user_id: number): NarrowTerm[] {
    switch (narrow.kind) {
        case "combined_feed":
            return [{operator: "in", operand: "home"}];
        case "mentions":
            return [{operator: "is", operand: "mentioned"}];
        case "starred":
            return [{operator: "is", operand: "starred"}];
        case "my_reactions":
            return [
                {operator: "has", operand: "reaction"},
                {operator: "sender", operand: current_user_id},
            ];
        case "channel":
            return [{operator: "channel", operand: narrow.channel_id}];
        case "topic":
            return [
                {operator: "channel", operand: narrow.channel_id},
                {operator: "topic", operand: narrow.topic},
            ];
        case "dm":
            return [{operator: "dm", operand: narrow.user_ids}];
    }
    // The server takes a date as the fetch's anchor, not a term.
    return narrow.terms
        .filter((term) => term.operator !== "date")
        .flatMap((term) => {
            // The server takes one person per "dm-including" term.
            const operands = term.operator === "dm-including" ? term.operand : [term.operand];
            return operands.map((operand) => ({
                operator: term.operator,
                operand,
                ...(term.negated && {negated: true}),
            }));
        });
}

const negated = z.boolean();
const filter_terms_schema = z.array(
    z.union([
        z.object({operator: z.literal("channel"), operand: z.number(), negated}),
        z.object({
            operator: z.enum(["dm", "dm-including"]),
            operand: z.array(z.number()),
            negated,
        }),
        z.object({
            operator: z.enum(["sender", "mentions", "id", "near", "with"]),
            operand: z.number(),
            negated,
        }),
        z.object({
            operator: z.enum(["topic", "is", "has", "in", "channels", "search", "date"]),
            operand: z.string(),
            negated,
        }),
    ]),
);

function parse_filter_key(json: string): NarrowCanonicalTerm[] | undefined {
    try {
        const parsed = filter_terms_schema.safeParse(JSON.parse(json));
        return parsed.success ? parsed.data : undefined;
    } catch {
        return undefined;
    }
}

// The inverse of narrow_key(). Topic keys are lower case, which is
// enough for matching, as topic matching ignores case.
export function narrow_from_key(key: string, current_user_id: number): Narrow | undefined {
    switch (key) {
        case "combined_feed":
        case "mentions":
        case "starred":
        case "my_reactions":
            return {kind: key};
    }
    const channel_match = /^channel:(\d+)$/.exec(key);
    if (channel_match) {
        return {kind: "channel", channel_id: Number(channel_match[1])};
    }
    const topic_match = /^topic:(\d+):(.*)$/s.exec(key);
    if (topic_match) {
        return {kind: "topic", channel_id: Number(topic_match[1]), topic: topic_match[2]!};
    }
    const dm_match = /^dm:(\d+(?:,\d+)*)$/.exec(key);
    if (dm_match) {
        return {kind: "dm", user_ids: dm_match[1]!.split(",").map(Number)};
    }
    if (key.startsWith("filter:")) {
        const terms = parse_filter_key(key.slice("filter:".length));
        const narrow = terms === undefined ? undefined : narrow_from_terms(terms, current_user_id);
        return narrow?.kind === "filter" ? narrow : undefined;
    }
    return undefined;
}

// Whether the client can tell which messages belong to the narrow.
// Full text search and some other operators need the server, as in
// the web app's Filter.can_apply_locally.
export function can_apply_locally(narrow: Narrow): boolean {
    return (
        narrow.kind !== "filter" ||
        narrow.terms.every((term) => term.operator !== "search" && term.operator !== "mentions")
    );
}

const terms_with_whole_conversations = new Set([
    "channel",
    "-channel",
    "topic",
    "-topic",
    "dm",
    "dm-including",
    "-dm-including",
    "is:dm",
    "-is:dm",
    "is:resolved",
    "-is:resolved",
    "is:followed",
    "-is:followed",
    "is:muted",
    "-is:muted",
    "in:home",
    "in:all",
    "channels:public",
    "-channels:public",
    "channels:archived",
    "-channels:archived",
    "channels:web-public",
    "-channels:web-public",
    "near",
    "with",
    "date",
]);

// Whether a view with a message has all the messages of its
// conversation, as the web app's
// Filter.contains_no_partial_conversations.
export function contains_no_partial_conversations(narrow: Narrow): boolean {
    switch (narrow.kind) {
        case "combined_feed":
        case "channel":
        case "topic":
        case "dm":
            return true;
        case "mentions":
        case "starred":
        case "my_reactions":
            return false;
    }
    return narrow.terms.every((term) => {
        const has_fixed_operand =
            term.operator === "is" || term.operator === "in" || term.operator === "channels";
        const name = has_fixed_operand ? `${term.operator}:${term.operand}` : term.operator;
        return terms_with_whole_conversations.has(term.negated ? `-${name}` : name);
    });
}

function in_home(place: MessagePlace, state: FilterState): boolean {
    // The combined feed is "in:home", as the web app's filter.ts
    // message_in_home.
    return (
        place.type === "private" || is_topic_visible_in_home(state, place.stream_id, place.topic)
    );
}

function element_in_content(content: string, selector: string): boolean {
    const html = new DOMParser().parseFromString(content, "text/html");
    return html.body.querySelector(selector) !== null;
}

function has_matches(operand: string, message: Message): boolean {
    switch (operand) {
        case "link":
            return element_in_content(message.content, "a");
        case "image":
            return element_in_content(message.content, ".message_inline_image, .inline-image");
        case "attachment":
            return element_in_content(
                message.content,
                "a[href^='/user_uploads'], img[src^='/user_uploads'], audio[src^='/user_uploads']",
            );
        case "reaction":
            return message.reactions.length > 0;
    }
    return false;
}

function is_matches(operand: string, message: Message): boolean {
    switch (operand) {
        case "starred":
            return message.is_starred;
        case "alerted":
            return message.has_alert_word;
        case "mentioned":
            return message.is_mentioned;
        case "unread":
            return !message.is_read;
    }
    return false;
}

// Whether a message, or a message in a place, matches a term the
// client can apply. undefined when a place is not enough to tell.
function term_matches(
    term: NarrowCanonicalTerm,
    message: Message | MessagePlace,
    state: FilterState,
): boolean | undefined {
    const full_message = "sender_id" in message ? message : undefined;
    switch (term.operator) {
        case "channel":
            return message.type === "stream" && message.stream_id === term.operand;
        case "channels": {
            if (message.type !== "stream") {
                return false;
            }
            const channel = find_channel(state, message.stream_id);
            switch (term.operand) {
                case "web-public":
                    return channel?.is_web_public === true;
                case "archived":
                    return channel?.is_archived === true;
            }
            return channel !== undefined && !channel.invite_only;
        }
        case "topic":
            return message.type === "stream" && lower_same(message.topic, term.operand);
        case "dm":
            return (
                message.type === "private" &&
                array_compare(
                    sorted_other_user_ids(message.recipient_ids, state.current_user_id),
                    term.operand,
                )
            );
        case "dm-including":
            return (
                message.type === "private" &&
                term.operand.every((user_id) => message.recipient_ids.includes(user_id))
            );
        case "in":
            return term.operand === "all" || in_home(message, state);
        case "is":
            switch (term.operand) {
                case "dm":
                    return message.type === "private";
                case "resolved":
                    return message.type === "stream" && is_resolved(message.topic);
                case "followed":
                    return (
                        message.type === "stream" &&
                        is_topic_followed(state, message.stream_id, message.topic)
                    );
                case "muted":
                    return !in_home(message, state);
            }
            return full_message && is_matches(term.operand, full_message);
        case "has":
            return full_message && has_matches(term.operand, full_message);
        case "sender":
            return full_message && full_message.sender_id === term.operand;
        case "id":
            return full_message && full_message.id === term.operand;
    }
    // near, with and date pick a message to show, not the messages.
    return true;
}

// Whether a message, or any message in a place, may belong to a
// narrow, for the narrows the client can apply.
function filter_matches(
    terms: readonly NarrowCanonicalTerm[],
    message: Message | MessagePlace,
    state: FilterState,
): boolean {
    return terms.every((term) => {
        const matches = term_matches(term, message, state);
        return matches === undefined || matches !== term.negated;
    });
}

// Whether a message in this place may belong to a loaded narrow,
// which then may miss messages moved there.
export function place_matches_narrow(
    place: MessagePlace,
    narrow: Narrow,
    state: FilterState,
): boolean {
    switch (narrow.kind) {
        case "combined_feed":
            return in_home(place, state);
        // A move keeps a message's flags, reactions and sender, so
        // these views already have every message that belongs to
        // them in their loaded range.
        case "mentions":
        case "starred":
        case "my_reactions":
            return false;
        case "filter":
            return can_apply_locally(narrow) && filter_matches(narrow.terms, place, state);
    }
    return filter_matches(narrow_to_terms(narrow, state.current_user_id), place, state);
}

// Whether an unread message in this place surely belongs to a narrow.
// False where that depends on more than its place, such as its sender.
export function unread_place_is_in_narrow(
    place: MessagePlace,
    narrow: Narrow,
    state: FilterState,
): boolean {
    return (
        place_matches_narrow(place, narrow, state) &&
        (narrow.kind !== "filter" ||
            narrow.terms.every(
                (term) =>
                    (term.operator === "is" && term.operand === "unread" && !term.negated) ||
                    term_matches(term, place, state) !== undefined,
            ))
    );
}

// Whether a message belongs to a narrow. False for a narrow the
// client cannot apply, whose messages only the server can tell.
export function message_matches_narrow(
    message: Message,
    narrow: Narrow,
    state: FilterState,
): boolean {
    switch (narrow.kind) {
        case "mentions":
        case "starred":
        case "my_reactions":
            return filter_matches(narrow_to_terms(narrow, state.current_user_id), message, state);
        case "filter":
            break;
        default:
            return place_matches_narrow(message, narrow, state);
    }
    if (!can_apply_locally(narrow)) {
        return false;
    }
    // A local echo's rendering misses links, images and uploads, as
    // the web app's Filter.can_apply_locally(is_local_echo).
    if (message.is_local_echo && narrow.terms.some((term) => term.operator === "has")) {
        return false;
    }
    return filter_matches(narrow.terms, message, state);
}
