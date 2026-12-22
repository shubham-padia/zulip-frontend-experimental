// The Markdown of links to channels and topics, adapted from
// zulip/zulip's web/src/topic_link_util.ts (Apache-2.0).

import type {NarrowUrlContext} from "./narrow_url.ts";
import {narrow_to_hash} from "./narrow_url.ts";
import type {ChannelInfo} from "./state/types.ts";

// Characters that would break the #**channel>topic** syntax.
const invalid_stream_topic_regex = /[`>*&[\]]|(\$\$)/g;

export function will_produce_broken_stream_topic_link(word: string): boolean {
    return new RegExp(invalid_stream_topic_regex).test(word);
}

const escaped_characters = new Map([
    ["`", "&#96;"],
    [">", "&gt;"],
    ["*", "&#42;"],
    ["&", "&amp;"],
    ["$$", "&#36;&#36;"],
    ["[", "&#91;"],
    ["]", "&#93;"],
]);

export function escape_markdown_syntax_characters(text: string): string {
    return text.replaceAll(invalid_stream_topic_regex, (match) => escaped_characters.get(match)!);
}

const original_characters = new Map(
    [...escaped_characters].map(([original, escaped]) => [escaped, original]),
);
const escaped_regex = new RegExp(original_characters.keys().toArray().join("|"), "g");

export function unescape_markdown_syntax_characters(text: string): string {
    return text.replaceAll(escaped_regex, (match) => original_characters.get(match)!);
}

// A link to a channel: "#**name**", or a Markdown link when the name
// has characters that would break that syntax.
export function get_stream_link_syntax(
    channel: ChannelInfo,
    url_context: NarrowUrlContext,
): string {
    if (will_produce_broken_stream_topic_link(channel.name)) {
        const url = narrow_to_hash({kind: "channel", channel_id: channel.stream_id}, url_context);
        return `[#${escape_markdown_syntax_characters(channel.name)}](${url})`;
    }
    return `#**${channel.name}**`;
}

// A link to a topic: "#**channel>topic**", or a Markdown link, which
// follows the message, if given, when its topic moves.
export function get_stream_topic_link_syntax(
    channel: ChannelInfo,
    topic: string,
    empty_topic_display_name: string,
    url_context: NarrowUrlContext,
    message_id?: number,
): string {
    if (
        will_produce_broken_stream_topic_link(topic) ||
        will_produce_broken_stream_topic_link(channel.name)
    ) {
        const url = narrow_to_hash(
            {kind: "topic", channel_id: channel.stream_id, topic},
            url_context,
        );
        const topic_display_name = topic === "" ? empty_topic_display_name : topic;
        const label = `#${escape_markdown_syntax_characters(channel.name)} > ${escape_markdown_syntax_characters(topic_display_name)}`;
        return `[${label}](${url}${message_id === undefined ? "" : `/with/${message_id}`})`;
    }
    return `#**${channel.name}>${topic}**`;
}
