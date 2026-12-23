// The links between topics found in the loaded messages, as
// zulip/zulip's message_store.topic_links_from_narrow and
// topic_links_to_narrow (Apache-2.0), for the topic menu's "View
// links". The web app keeps maps of the links that it updates as
// messages arrive, change and move; here they are worked out from the
// loaded messages when the menu opens, and again when messages arrive
// or move, without bookkeeping.

import {untrack} from "solid-js";

import type {NarrowUrlContext} from "../narrow_url.ts";
import {parse_narrow_location} from "../narrow_url.ts";
import {find_channel} from "../state/channel_info.ts";
import type {MessageOutline} from "../state/message_outlines.ts";
import {message_outlines} from "../state/message_outlines.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState} from "../state/types.ts";
import {lower_same} from "../util.ts";

// A link to a message, or to a topic: either unanchored, or anchored
// on a message, which the link follows if it moves.
export type TopicLink = {
    channel_id: number;
    topic: string;
    message_id: number | undefined;
    kind: "message" | "topic";
};

type LinksState = AppState;

type ChannelOutline = Extract<MessageOutline, {type: "stream"}>;

// The links each message's content has, by message id, until its
// content changes.
const parsed_links = new Map<number, {content: string; links: TopicLink[]}>();

function parse_links(content: string, realm_url: string, context: NarrowUrlContext): TopicLink[] {
    const template = document.createElement("template");
    template.innerHTML = content;
    const realm_origin = new URL(realm_url).origin;
    const links: TopicLink[] = [];
    for (const anchor of template.content.querySelectorAll("a[href]")) {
        let url: URL;
        try {
            url = new URL(anchor.getAttribute("href") ?? "", realm_url);
        } catch {
            continue;
        }
        if (url.origin !== realm_origin || !url.hash.startsWith("#narrow/")) {
            continue;
        }
        const location = parse_narrow_location(url.hash, context);
        // A link to just a channel says too little to be worth
        // listing, as in the web app.
        if (location?.narrow.kind !== "topic") {
            continue;
        }
        const operator = url.hash.split("/").at(-2);
        links.push({
            channel_id: location.narrow.channel_id,
            topic: location.narrow.topic,
            message_id: location.anchor_message_id ?? location.with_message_id,
            kind: operator === "near" ? "message" : "topic",
        });
    }
    return links;
}

function links_of(state: LinksState, message_id: number, context: NarrowUrlContext): TopicLink[] {
    // Untracked, as following the content of tens of thousands of
    // messages would make the menu slow to open.
    const content = untrack(() => state.messages[message_id]?.content) ?? "";
    // Parsing HTML is slow, and most messages have no narrow links.
    if (!content.includes("#narrow/")) {
        return [];
    }
    const cached = parsed_links.get(message_id);
    if (cached?.content === content) {
        return cached.links;
    }
    const links = parse_links(content, state.realm.realm_url, context);
    parsed_links.set(message_id, {content, links});
    return links;
}

// The link's target where it is now: a linked message, or the message
// a topic link is anchored on, may have moved since. Links to a muted
// user's message, to a deleted one, and to channels the user cannot
// see, are left out.
function resolve(state: LinksState, link: TopicLink): TopicLink | undefined {
    let target = link;
    const {message_id} = link;
    if (message_id !== undefined) {
        const message = state.messages[message_id];
        const last_topic = state.topics_of_deleted_messages[message_id];
        if (last_topic !== undefined) {
            if (link.kind === "message") {
                return undefined;
            }
            target = {...link, ...last_topic, message_id: undefined};
        } else if (message !== undefined) {
            if (
                message.type !== "stream" ||
                (link.kind === "message" && state.muted_user_ids[message.sender_id] === true)
            ) {
                return undefined;
            }
            target = {...link, channel_id: message.stream_id, topic: message.topic};
        } else {
            const move = state.moves_of_unloaded_messages.findLast((each) =>
                each.message_ids.includes(message_id),
            );
            if (move !== undefined) {
                target = {...link, channel_id: move.channel_id, topic: move.topic};
            }
        }
    }
    return find_channel(state, target.channel_id) === undefined ? undefined : target;
}

function same_topic(
    a: {channel_id: number; topic: string},
    channel_id: number,
    topic: string,
): boolean {
    return a.channel_id === channel_id && lower_same(a.topic, topic);
}

// The loaded channel messages that links count from, oldest first.
function linking_messages(state: LinksState): ChannelOutline[] {
    const muted_user_ids = new Set(Object.keys(state.muted_user_ids).map(Number));
    return message_outlines(state)
        .filter(
            (outline): outline is ChannelOutline =>
                outline.type === "stream" &&
                !outline.is_local_echo &&
                !muted_user_ids.has(outline.sender_id),
        )
        .toSorted((a, b) => a.id - b.id);
}

// The topics and messages that the topic's messages link to, each
// once, and not the topic itself.
export function topic_links_from(
    state: LinksState,
    channel_id: number,
    topic: string,
): TopicLink[] {
    const context = make_narrow_url_context(state);
    const found: TopicLink[] = [];
    const seen = new Set<string>();
    for (const message of linking_messages(state)) {
        if (!same_topic({channel_id: message.stream_id, topic: message.topic}, channel_id, topic)) {
            continue;
        }
        for (const link of links_of(state, message.id, context)) {
            const target = resolve(state, link);
            if (target === undefined || same_topic(target, channel_id, topic)) {
                continue;
            }
            // Two topic links to the same topic are the same, even
            // anchored on different messages.
            const key = JSON.stringify([
                target.channel_id,
                target.topic.toLowerCase(),
                target.kind === "message" ? target.message_id : undefined,
            ]);
            if (!seen.has(key)) {
                seen.add(key);
                found.push(target);
            }
        }
    }
    return found;
}

// The first message of each other topic that links to the topic.
export function topic_links_to(state: LinksState, channel_id: number, topic: string): TopicLink[] {
    const context = make_narrow_url_context(state);
    const found: TopicLink[] = [];
    const seen = new Set<string>();
    for (const message of linking_messages(state)) {
        const source = {channel_id: message.stream_id, topic: message.topic};
        if (same_topic(source, channel_id, topic)) {
            continue;
        }
        // First, as most messages have none.
        const links = links_of(state, message.id, context);
        if (links.length === 0) {
            continue;
        }
        const key = JSON.stringify([source.channel_id, source.topic.toLowerCase()]);
        if (seen.has(key)) {
            continue;
        }
        const links_here = links.some((link) => {
            const target = resolve(state, link);
            return target !== undefined && same_topic(target, channel_id, topic);
        });
        if (links_here) {
            seen.add(key);
            found.push({...source, message_id: message.id, kind: "message"});
        }
    }
    return found;
}
