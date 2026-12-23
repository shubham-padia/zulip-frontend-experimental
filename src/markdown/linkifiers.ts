// The organization's linkifiers, for the client's own rendering of
// messages and topics, as zulip/zulip's web/src/linkifiers.ts and
// get_topic_links in its web/src/markdown.ts (Apache-2.0).

import type {Matcher, RE2JS} from "re2js";

import type {LinkifierMatcher, LinkifierRegex} from "../../third/marked/lib/marked.js";
import type {Linkifier, TopicLink} from "../state/types.ts";
import {expand_url_template} from "../url_template.ts";
import {escape_html} from "../util.ts";

import {bounded_linkifier_regex, named_groups} from "./linkifier_regex.ts";

export type CompiledLinkifier = {
    regex: RE2JS;
    url_template: string;
};

// Undefined for a linkifier whose pattern the client cannot read, or
// not yet, so that only the server knows what it links.
export function compile_linkifier(linkifier: Linkifier): CompiledLinkifier | undefined {
    const regex = bounded_linkifier_regex(linkifier.pattern);
    return regex === undefined ? undefined : {regex, url_template: linkifier.url_template};
}

function link_url(url_template: string, matcher: Matcher): string {
    return expand_url_template(url_template, named_groups(matcher));
}

// A linkifier as Zulip's fork of marked uses it.
export function make_marked_linkifier(linkifier: CompiledLinkifier): LinkifierRegex {
    return {
        matcher(text): LinkifierMatcher {
            const matcher = linkifier.regex.matcher(text);
            return {
                find: () => matcher.find(),
                start: () => matcher.start(),
                end: () => matcher.end(),
                // marked puts the groups in its HTML as they are.
                group: (index) => escape_html(matcher.group(index) ?? ""),
                groupCount: () => matcher.groupCount(),
                url: () => link_url(linkifier.url_template, matcher),
            };
        },
    };
}

type Link = TopicLink & {index: number};

function is_overlapping(a: Link, b: Link): boolean {
    return a.index < b.index + b.text.length && b.index < a.index + a.text.length;
}

function links_of_linkifier(topic: string, linkifier: CompiledLinkifier): Link[] {
    const links: Link[] = [];
    let position = 0;
    while (position < topic.length) {
        const matcher = linkifier.regex.matcher(topic.slice(position));
        if (!matcher.find()) {
            break;
        }
        const index = position + matcher.start(2);
        const text = matcher.group(2) ?? "";
        links.push({url: link_url(linkifier.url_template, matcher), text, index});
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
