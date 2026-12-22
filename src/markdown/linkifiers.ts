// The organization's linkifiers, for the client's own rendering of
// messages and topics, as zulip/zulip's web/src/linkifiers.ts and
// get_topic_links in its web/src/markdown.ts (Apache-2.0).

import type {LinkifierMatcher, LinkifierRegex} from "../../third/marked/lib/marked.js";
import type {Linkifier, TopicLink} from "../state/types.ts";
import {expand_url_template} from "../url_template.ts";
import {escape_html} from "../util.ts";

import {bounded_linkifier_regex} from "./linkifier_regex.ts";

export type CompiledLinkifier = {
    regex: RegExp;
    url_template: string;
};

// Undefined for a linkifier whose pattern the client cannot read, so
// that only the server knows what it links.
export function compile_linkifier(linkifier: Linkifier): CompiledLinkifier | undefined {
    const regex = bounded_linkifier_regex(linkifier.pattern);
    return regex === undefined ? undefined : {regex, url_template: linkifier.url_template};
}

function link_url(match: RegExpExecArray, url_template: string): string {
    return expand_url_template(url_template, match.groups ?? {});
}

// A linkifier with the part of re2js's interface that Zulip's fork of
// marked uses.
export function make_marked_linkifier({regex, url_template}: CompiledLinkifier): LinkifierRegex {
    return {
        matcher(text): LinkifierMatcher {
            const match = regex.exec(text);
            return {
                find: () => match !== null,
                start: () => match?.index ?? 0,
                end: () => (match === null ? 0 : match.index + match[0].length),
                // marked puts the groups in its HTML as they are.
                group: (index) => escape_html(match?.[index] ?? ""),
                groupCount: () => (match?.length ?? 1) - 1,
                url: () => (match === null ? "" : link_url(match, url_template)),
            };
        },
    };
}

type Link = TopicLink & {index: number};

function is_overlapping(a: Link, b: Link): boolean {
    return a.index < b.index + b.text.length && b.index < a.index + a.text.length;
}

function links_of_linkifier(topic: string, {regex, url_template}: CompiledLinkifier): Link[] {
    const links: Link[] = [];
    let position = 0;
    while (position < topic.length) {
        const match = regex.exec(topic.slice(position));
        if (match === null) {
            break;
        }
        const index = position + match.index + match[1]!.length;
        const text = match[2]!;
        links.push({url: link_url(match, url_template), text, index});
        // What follows a link may also be what comes before the next.
        position = Math.max(index + text.length, position + 1);
    }
    return links;
}

// The links that a topic's text stands for, in order: what the
// linkifiers link, the first linkifier winning where two overlap, and
// then the URLs in it, as the server's topic_links.
export function get_topic_links(topic: string, linkifiers: readonly Linkifier[]): TopicLink[] {
    const urls = topic
        // Slightly modified from third/marked.
        .matchAll(/\b(https?:\/\/[^\s<]+[^\s"'),.:;<\]])/g)
        .map((match): Link => ({url: match[0], text: match[0], index: match.index}));
    const candidates = [
        ...linkifiers
            .map((linkifier) => compile_linkifier(linkifier))
            .filter((linkifier) => linkifier !== undefined)
            .flatMap((linkifier) => links_of_linkifier(topic, linkifier)),
        ...urls,
    ];
    const links: Link[] = [];
    for (const candidate of candidates) {
        if (links.every((link) => !is_overlapping(link, candidate))) {
            links.push(candidate);
        }
    }
    return links.toSorted((a, b) => a.index - b.index).map(({url, text}) => ({url, text}));
}
