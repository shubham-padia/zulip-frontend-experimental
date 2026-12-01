// Narrow URLs, compatible with the Zulip web app's hash URLs. See
// the Zulip URL spec at https://zulip.com/api/zulip-urls. The
// encoding helpers are adapted from zulip/zulip's
// web/src/internal_url.ts and web/src/hash_util.ts (Apache-2.0).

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
    | {kind: "dm"; user_ids: number[]};

export type NarrowUrlContext = {
    channel_name: (channel_id: number) => string | undefined;
    channel_id_by_name: (name: string) => number | undefined;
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
    }
    return `#narrow/dm/${encode_user_ids(narrow.user_ids, context)}`;
}

function decode_channel(slug: string, context: NarrowUrlContext): number | undefined {
    // Modern slugs are "42" or "42-channel-name". Old links use just
    // the channel name, and must keep working.
    const match = /^(\d+)(?:-.*)?$/.exec(slug);
    const id_from_slug = match ? Number.parseInt(match[1]!, 10) : undefined;
    if (id_from_slug !== undefined && context.channel_name(id_from_slug) !== undefined) {
        return id_from_slug;
    }
    return context.channel_id_by_name(slug) ?? id_from_slug;
}

export function sorted_other_user_ids(user_ids: number[], current_user_id: number): number[] {
    const others = user_ids.filter((user_id) => user_id !== current_user_id);
    return (others.length > 0 ? others : [current_user_id]).toSorted((a, b) => a - b);
}

function decode_user_ids(slug: string, context: NarrowUrlContext): number[] | undefined {
    if (slug === "me") {
        return [context.current_user_id];
    }
    // The text from the first hyphen after a digit is only a hint,
    // as in "15-King-Hamlet".
    const id_list = slug.replace(/(\d)-.*/, "$1").split(",");
    const user_ids = id_list.map(Number);
    if (
        id_list.some((id) => !/^\d+$/.test(id)) ||
        user_ids.some((id) => !Number.isSafeInteger(id))
    ) {
        return undefined;
    }
    return sorted_other_user_ids(user_ids, context.current_user_id);
}

// Returns undefined for a hash that is not a narrow this client
// supports yet.
export function parse_narrow_hash(hash: string, context: NarrowUrlContext): Narrow | undefined {
    const path = hash.startsWith("#") ? hash.slice(1) : hash;
    if (path === "" || path === "feed" || path === "all_messages") {
        return {kind: "combined_feed"};
    }

    const parts = path.split("/");
    if (parts[0] !== "narrow") {
        return undefined;
    }

    let channel_id: number | undefined;
    let topic: string | undefined;
    let user_ids: number[] | undefined;
    let is_operand: string | undefined;
    let has_operand: string | undefined;
    let sender_ids: number[] | undefined;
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
            switch (operator) {
                case "channel":
                case "stream":
                    if (channel_id !== undefined) {
                        return undefined;
                    }
                    channel_id = decode_channel(decode_hash_component(operand), context);
                    if (channel_id === undefined) {
                        return undefined;
                    }
                    break;
                case "topic":
                case "subject":
                    if (topic !== undefined) {
                        return undefined;
                    }
                    topic = decode_hash_component(operand);
                    break;
                case "dm":
                case "pm-with":
                    if (user_ids !== undefined) {
                        return undefined;
                    }
                    user_ids = decode_user_ids(operand, context);
                    if (user_ids === undefined) {
                        return undefined;
                    }
                    break;
                case "is":
                    if (is_operand !== undefined) {
                        return undefined;
                    }
                    is_operand = decode_hash_component(operand);
                    break;
                case "has":
                    if (has_operand !== undefined) {
                        return undefined;
                    }
                    has_operand = decode_hash_component(operand);
                    break;
                case "sender":
                    if (sender_ids !== undefined) {
                        return undefined;
                    }
                    sender_ids = decode_user_ids(operand, context);
                    if (sender_ids === undefined) {
                        return undefined;
                    }
                    break;
                // Links to a message in a conversation open the whole
                // conversation for now.
                case "near":
                case "with":
                    break;
                default:
                    return undefined;
            }
        }
    } catch (error) {
        if (error instanceof URIError) {
            return undefined;
        }
        throw error;
    }

    const operands = {channel_id, topic, user_ids, is_operand, has_operand, sender_ids};
    // Whether the narrow has no operators but these.
    const has_only = (...names: (keyof typeof operands)[]): boolean =>
        Object.entries(operands).every(
            ([name, operand]) => operand === undefined || names.some((allowed) => allowed === name),
        );
    if (is_operand !== undefined) {
        if (!has_only("is_operand")) {
            return undefined;
        }
        switch (is_operand) {
            case "mentioned":
                return {kind: "mentions"};
            case "starred":
                return {kind: "starred"};
        }
        return undefined;
    }
    if (has_operand !== undefined || sender_ids !== undefined) {
        return has_only("has_operand", "sender_ids") &&
            has_operand === "reaction" &&
            sender_ids?.length === 1 &&
            sender_ids[0] === context.current_user_id
            ? {kind: "my_reactions"}
            : undefined;
    }
    if (user_ids !== undefined) {
        return channel_id === undefined && topic === undefined ? {kind: "dm", user_ids} : undefined;
    }
    if (channel_id === undefined) {
        return undefined;
    }
    if (topic !== undefined) {
        return {kind: "topic", channel_id, topic};
    }
    return {kind: "channel", channel_id};
}
