// Narrow URLs, compatible with the Zulip web app's hash URLs. See
// the Zulip URL spec at https://zulip.com/api/zulip-urls. The
// encoding helpers are adapted from zulip/zulip's
// web/src/internal_url.ts and web/src/hash_util.ts (Apache-2.0).

import type {NarrowCanonicalTerm} from "./narrow_terms.ts";
import {canonicalize_operator, convert_suggestion_to_term} from "./narrow_terms.ts";
import {sorted_other_user_ids} from "./people.ts";
import {is_numeric_string} from "./util.ts";

export type Narrow =
    | {kind: "combined_feed"}
    // is:mentioned, is:starred, and has:reaction sender:me, the
    // views the web app calls Mentions, Starred messages and
    // Reactions.
    | {kind: "mentions"}
    | {kind: "starred"}
    | {kind: "my_reactions"}
    | {kind: "channel"; channel_id: number}
    | {kind: "topic"; channel_id: number; topic: string}
    // The other participants, sorted; just the current user for a
    // conversation with themselves.
    | {kind: "dm"; user_ids: number[]}
    // Any other combination of search terms, such as "is:starred"
    // or a free text search. Never one of the narrows above.
    | {kind: "filter"; terms: NarrowCanonicalTerm[]};

export type NarrowUrlContext = {
    channel_name: (channel_id: number) => string | undefined;
    channel_id_by_name: (name: string) => number | undefined;
    // The channel that had the name before it was renamed.
    channel_id_by_old_name: (name: string) => number | undefined;
    user_full_name: (user_id: number) => string | undefined;
    current_user_id: number;
};

// ' and ! here gets encoded by urllib in zerver but aren't in
// encodeURIComponent so the hashReplacements here isn't in sync
// with the hashReplacements in zerver/lib/url_encoding.py.
// We escape * to bypass server markdown double tag pattern.
const hash_replacements = new Map([
    ["%", "."],
    ["!", ".21"],
    ["'", ".27"],
    ["(", ".28"],
    [")", ".29"],
    ["*", ".2A"],
    [".", ".2E"],
]);

// Some browsers zealously URI-decode the contents of
// window.location.hash. So we hide our URI-encoding
// by replacing % with . (like MediaWiki).
export function encode_hash_component(str: string): string {
    return encodeURIComponent(str).replaceAll(/[%!'()*.]/g, (matched) =>
        hash_replacements.get(matched)!,
    );
}

// Throws a URIError for a malformed component.
export function decode_hash_component(str: string): string {
    return decodeURIComponent(str.replaceAll(".", "%"));
}

function encode_channel(channel_id: number, context: NarrowUrlContext): string {
    // The name part of the URL doesn't really matter, so we try to
    // make it pretty.
    const name = (context.channel_name(channel_id) ?? "unknown").replaceAll(" ", "-");
    const slug = `${channel_id}-${name}`;

    // Only include the name as a hint when encoding does not greatly
    // lengthen it.
    const encoded_slug = encode_hash_component(slug);
    if (encoded_slug.length - slug.length > 10 || encoded_slug.length > slug.length * 1.5) {
        return String(channel_id);
    }
    return encoded_slug;
}

function encode_user_ids(user_ids: number[], context: NarrowUrlContext): string {
    const ids = user_ids.join(",");
    if (user_ids.length > 1) {
        return `${ids}-group`;
    }
    const full_name = context.user_full_name(user_ids[0]!);
    if (full_name === undefined) {
        return ids;
    }
    const slug = encode_hash_component(
        full_name.replaceAll(/[ "%/<>`\p{Cc}\p{Cf}\p{Co}\p{Cn}]+/gu, "-"),
    );
    return `${ids}-${slug}`;
}

function encode_operand(term: NarrowCanonicalTerm, context: NarrowUrlContext): string {
    switch (term.operator) {
        case "channel":
            return encode_channel(term.operand, context);
        case "dm":
        case "dm-including":
            return encode_user_ids(term.operand, context);
        case "sender":
        case "mentions":
            return encode_user_ids([term.operand], context);
    }
    return encode_hash_component(String(term.operand));
}

export function narrow_to_hash(narrow: Narrow, context: NarrowUrlContext): string {
    switch (narrow.kind) {
        case "combined_feed":
            return "#feed";
        case "mentions":
            return "#narrow/is/mentioned";
        case "starred":
            return "#narrow/is/starred";
        case "my_reactions":
            return "#narrow/has/reaction/sender/me";
        case "channel":
            return `#narrow/channel/${encode_channel(narrow.channel_id, context)}`;
        case "topic":
            return `#narrow/channel/${encode_channel(narrow.channel_id, context)}/topic/${encode_hash_component(narrow.topic)}`;
        case "dm":
            return `#narrow/dm/${encode_user_ids(narrow.user_ids, context)}`;
    }
    const parts = narrow.terms.map(
        (term) =>
            `${encode_hash_component(`${term.negated ? "-" : ""}${term.operator}`)}/${encode_operand(term, context)}`,
    );
    return `#narrow/${parts.join("/")}`;
}

// The hash of a narrow opened at a message, as the web app's
// "near" links: "#narrow/channel/9-Denmark/near/30".
export function narrow_near_hash(
    narrow: Narrow,
    message_id: number,
    context: NarrowUrlContext,
): string {
    const base = narrow.kind === "combined_feed" ? "#narrow" : narrow_to_hash(narrow, context);
    return `${base}/near/${encode_hash_component(String(message_id))}`;
}

// The hash of a conversation with one of its messages, which keeps
// working after the conversation is moved or renamed, as the web
// app's channel_topic_permalink_hash. Without a message, or with one
// that is still being sent, which has a fraction for its id, it is the
// plain link.
export function narrow_permalink_hash(
    narrow: Narrow,
    message_id: number | undefined,
    context: NarrowUrlContext,
): string {
    const hash = narrow_to_hash(narrow, context);
    return message_id !== undefined && Number.isSafeInteger(message_id) && message_id > 0
        ? `${hash}/with/${message_id}`
        : hash;
}

// The URL of a channel's list of topics, Zulip's Inbox view of one
// channel, as the web app's by_channel_topic_list_url.
export function channel_topic_list_hash(channel_id: number, context: NarrowUrlContext): string {
    return `#topics/channel/${encode_channel(channel_id, context)}`;
}

// The terms of a narrow, as the search bar shows them. The combined
// feed has none, as in the web app.
export function narrow_to_terms(narrow: Narrow, current_user_id: number): NarrowCanonicalTerm[] {
    switch (narrow.kind) {
        case "combined_feed":
            return [];
        case "mentions":
            return [{operator: "is", operand: "mentioned", negated: false}];
        case "starred":
            return [{operator: "is", operand: "starred", negated: false}];
        case "my_reactions":
            return [
                {operator: "has", operand: "reaction", negated: false},
                {operator: "sender", operand: current_user_id, negated: false},
            ];
        case "channel":
            return [{operator: "channel", operand: narrow.channel_id, negated: false}];
        case "topic":
            return [
                {operator: "channel", operand: narrow.channel_id, negated: false},
                {operator: "topic", operand: narrow.topic, negated: false},
            ];
        case "dm":
            return [{operator: "dm", operand: narrow.user_ids, negated: false}];
    }
    return narrow.terms;
}

// The narrow for search terms: one of the narrows above where the
// terms are just those of one, else a filter. "near" and "with" pick
// the message the view opens at, not the view, so they are left out.
export function narrow_from_terms(
    all_terms: readonly NarrowCanonicalTerm[],
    current_user_id: number,
): Narrow {
    const terms = all_terms.filter((term) => term.operator !== "near" && term.operator !== "with");
    const [only] = terms;
    if (terms.length === 1 && only?.operator === "is" && only.operand === "muted" && only.negated) {
        // The new name of "in:home" in Zulip.
        return {kind: "combined_feed"};
    }
    if (terms.some((term) => term.negated)) {
        return {kind: "filter", terms};
    }
    const [first, second] = terms;
    if (first === undefined) {
        return {kind: "combined_feed"};
    }
    if (second === undefined) {
        switch (first.operator) {
            case "in":
                if (first.operand === "home") {
                    return {kind: "combined_feed"};
                }
                break;
            case "is":
                if (first.operand === "mentioned") {
                    return {kind: "mentions"};
                }
                if (first.operand === "starred") {
                    return {kind: "starred"};
                }
                break;
            case "channel":
                return {kind: "channel", channel_id: first.operand};
            case "dm":
                return {kind: "dm", user_ids: first.operand};
        }
    } else if (terms.length === 2) {
        const channel = terms.find((term) => term.operator === "channel");
        const topic = terms.find((term) => term.operator === "topic");
        if (channel?.operator === "channel" && topic?.operator === "topic") {
            return {kind: "topic", channel_id: channel.operand, topic: topic.operand};
        }
        const has = terms.find((term) => term.operator === "has");
        const sender = terms.find((term) => term.operator === "sender");
        if (
            has?.operator === "has" &&
            has.operand === "reaction" &&
            sender?.operator === "sender" &&
            sender.operand === current_user_id
        ) {
            return {kind: "my_reactions"};
        }
    }
    return {kind: "filter", terms};
}

function decode_channel(slug: string, context: NarrowUrlContext): number | undefined {
    // Modern slugs are "42" or "42-channel-name". Old links use just
    // the channel name, and must keep working.
    const match = /^(\d+)(?:-.*)?$/.exec(slug);
    const id_from_slug = match ? Number.parseInt(match[1]!, 10) : undefined;
    if (id_from_slug !== undefined && context.channel_name(id_from_slug) !== undefined) {
        return id_from_slug;
    }
    return context.channel_id_by_name(slug) ?? context.channel_id_by_old_name(slug) ?? id_from_slug;
}

// Stands in for a user or channel that a link fails to identify, as
// the web app's UNKNOWN_USER_ID. The view then says that they do not
// exist.
const UNKNOWN_ID = -1;

function decode_user_ids(slug: string, context: NarrowUrlContext): number[] {
    if (slug === "me") {
        return [context.current_user_id];
    }
    // The text from the first hyphen after a digit is only a hint,
    // as in "15-King-Hamlet".
    const id_list = slug.replace(/(\d)-.*/, "$1").split(",");
    const user_ids = id_list.map((member) => {
        const id = Number(member);
        return is_numeric_string(member) && Number.isSafeInteger(id) ? id : UNKNOWN_ID;
    });
    return sorted_other_user_ids(user_ids, context.current_user_id);
}

function decode_term(
    raw_operator: string,
    raw_operand: string,
    context: NarrowUrlContext,
): NarrowCanonicalTerm | undefined {
    const negated = raw_operator.startsWith("-");
    const operator = canonicalize_operator(negated ? raw_operator.slice(1) : raw_operator);
    // Only a topic may be empty.
    if (operator === undefined || (operator !== "topic" && raw_operand === "")) {
        return undefined;
    }
    switch (operator) {
        case "channel": {
            const channel_id = decode_channel(decode_hash_component(raw_operand), context);
            return {operator, operand: channel_id ?? UNKNOWN_ID, negated};
        }
        case "dm":
        case "dm-including": {
            return {operator, operand: decode_user_ids(raw_operand, context), negated};
        }
        case "sender":
        case "mentions": {
            // mentions:me is is:mentioned.
            if (operator === "mentions" && raw_operand === "me") {
                return {operator: "is", operand: "mentioned", negated};
            }
            const user_ids = decode_user_ids(raw_operand, context);
            // Neither takes a group.
            const user_id = user_ids.length === 1 ? user_ids[0]! : UNKNOWN_ID;
            return {operator, operand: user_id, negated};
        }
        case "topic":
        case "search":
            return {operator, operand: decode_hash_component(raw_operand), negated};
    }
    // Message ids and the is:, has:, in: and channels: keywords are
    // checked as in the search bar.
    return convert_suggestion_to_term(
        {operator, operand: decode_hash_component(raw_operand), negated},
        /* v8 ignore next -- @preserve only the operators above name people */
        {...context, user_id_by_email_or_name: () => undefined},
    );
}

// The terms of a "#narrow/..." hash, in their order in the URL, or
// undefined for a hash that is not a valid narrow.
export function parse_narrow_terms(
    hash: string,
    context: NarrowUrlContext,
): NarrowCanonicalTerm[] | undefined {
    const path = hash.startsWith("#") ? hash.slice(1) : hash;
    const parts = path.split("/");
    if (parts[0] !== "narrow") {
        return undefined;
    }

    const terms: NarrowCanonicalTerm[] = [];
    try {
        for (let i = 1; i < parts.length; i += 2) {
            const operator = decode_hash_component(parts[i]!);
            // As in the web app, an empty operator ends the narrow,
            // so a trailing slash is ignored.
            if (operator === "") {
                break;
            }
            const operand = parts[i + 1];
            if (operand === undefined) {
                return undefined;
            }
            const term = decode_term(operator, operand, context);
            if (term === undefined) {
                return undefined;
            }
            terms.push(term);
        }
    } catch (error) {
        if (error instanceof URIError) {
            return undefined;
        }
        throw error;
    }
    if (terms.length === 0) {
        return undefined;
    }
    return terms;
}

// A view, and the message its link names: with "near", the one to open
// it at; with "with", one that the conversation of the link has, also
// after it was moved.
export type NarrowLocation = {
    narrow: Narrow;
    anchor_message_id?: number;
    with_message_id?: number;
};

// Returns undefined for a hash that is not a narrow this client
// supports yet.
export function parse_narrow_hash(hash: string, context: NarrowUrlContext): Narrow | undefined {
    return parse_narrow_location(hash, context)?.narrow;
}

export function parse_narrow_location(
    hash: string,
    context: NarrowUrlContext,
): NarrowLocation | undefined {
    const path = hash.startsWith("#") ? hash.slice(1) : hash;
    if (["", "feed", "all_messages", "narrow", "narrow/"].includes(path)) {
        return {narrow: {kind: "combined_feed"}};
    }

    const terms = parse_narrow_terms(hash, context);
    if (terms === undefined) {
        return undefined;
    }
    const narrow = narrow_from_terms(terms, context.current_user_id);
    const near = terms.findLast((term) => term.operator === "near");
    if (near?.operator === "near") {
        return {narrow, anchor_message_id: near.operand};
    }
    const conversation = terms.findLast((term) => term.operator === "with");
    return conversation?.operator === "with"
        ? {narrow, with_message_id: conversation.operand}
        : {narrow};
}

// Parses a link to a channel's list of topics, "#topics/channel/42"
// with a channel slug as in narrow links. As in the web app, a
// channel that cannot be found gives a view that says so, so its id
// is undefined. Returns undefined for any other hash.
export function parse_channel_topic_list_hash(
    hash: string,
    context: NarrowUrlContext,
): {channel_id: number | undefined} | undefined {
    const path = hash.startsWith("#") ? hash.slice(1) : hash;
    const parts = path.split("/");
    // As in narrow links, a trailing slash is ignored.
    if (parts.at(-1) === "") {
        parts.pop();
    }
    if (parts.length !== 3 || parts[0] !== "topics") {
        return undefined;
    }
    try {
        if (canonicalize_operator(decode_hash_component(parts[1]!)) !== "channel") {
            return undefined;
        }
        const channel_id = decode_channel(decode_hash_component(parts[2]!), context);
        return {
            channel_id:
                channel_id !== undefined && context.channel_name(channel_id) !== undefined
                    ? channel_id
                    : undefined,
        };
    } catch (error) {
        if (error instanceof URIError) {
            return undefined;
        }
        throw error;
    }
}

// A link to a narrow on the organization's server, for sharing.
export function narrow_link(realm_url: string, hash: string): string {
    return `${realm_url.replace(/\/$/, "")}/${hash}`;
}
