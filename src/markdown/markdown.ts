// Zulip's Markdown processor for the client, as zulip/zulip's
// web/src/markdown.ts (Apache-2.0), with Zulip's fork of marked in
// third/marked. See
// https://zulip.readthedocs.io/en/latest/subsystems/markdown.html.
//
// The server renders every message; this rendering is only for a
// local echo until the server's arrives. Where it cannot match the
// server, it gives up instead of guessing: a helper throws
// BackendOnlySyntaxError, and parse returns undefined.

import marked from "../../third/marked/lib/marked.js";
import type {MarkedOptions, RegExpOrStub} from "../../third/marked/lib/marked.js";
import {escape_html} from "../util.ts";

import {process_fenced_code, wrap_code} from "./fenced_code.ts";
import type {CompiledLinkifier} from "./linkifiers.ts";
import {make_marked_linkifier} from "./linkifiers.ts";
import {render_inline_tex, render_tex_block} from "./tex_renderer.ts";

export class BackendOnlySyntaxError extends Error {
    constructor() {
        super("Only the server can render this message.");
        this.name = "BackendOnlySyntaxError";
    }
}

// What the parser needs to know about the organization. A helper
// throws BackendOnlySyntaxError where only the server can decide,
// such as for a user the client does not know.
export type MarkdownHelpers = {
    // Users
    get_actual_name_from_user_id: (user_id: number) => string | undefined;
    get_user_id_from_name: (full_name: string) => number | undefined;
    is_valid_full_name_and_user_id: (full_name: string, user_id: number) => boolean;
    my_user_id: () => number;
    is_valid_user_id: (user_id: number) => boolean;

    // User groups
    get_user_group_from_name: (name: string) => {id: number; name: string} | undefined;
    is_member_of_user_group: (user_group_id: number, user_id: number) => boolean;

    // Channels
    get_stream_by_name: (stream_name: string) => {stream_id: number; name: string};
    is_empty_topic_only_channel: (stream_id: number) => boolean;
    // URLs such as "#narrow/channel/9-Denmark".
    stream_hash: (stream_id: number) => string;
    stream_topic_hash: (stream_id: number, topic: string) => string;
    // How to show a topic, such as "general chat" for "".
    get_topic_display_name: (topic: string) => string;

    // Linkifiers, or undefined if there is one that only the server can read.
    get_linkifiers: () => CompiledLinkifier[] | undefined;

    // Settings
    should_translate_emoticons: () => boolean;

    // Emoji
    get_emoji_name: (codepoint: string) => string | undefined;
    get_emoji_codepoint: (emoji_name: string) => string | undefined;
    get_realm_emoji_url: (emoji_name: string) => string | undefined;
};

export type ParseResult = {
    content: string;
    flags: string[];
};

// The emoticons the server translates to emoji, from Zulip's
// tools/setup/emoji/emoji_setup_utils.py.
const emoticon_conversions: [string, string][] = [
    [":)", ":slight_smile:"],
    ["(:", ":slight_smile:"],
    [":(", ":frown:"],
    ["<3", ":heart:"],
    [":|", ":neutral:"],
    [":/", ":confused:"],
    [";)", ":wink:"],
    [":D", ":smile:"],
    [":o", ":open_mouth:"],
    [":O", ":open_mouth:"],
    [":p", ":stuck_out_tongue:"],
    [":P", ":stuck_out_tongue:"],
];

const emoticon_translations = emoticon_conversions.map(([emoticon, replacement_text]) => ({
    regex: new RegExp("(" + emoticon.replaceAll(/[$()*+.?[\\\]^{|}]/g, "\\$&") + ")", "g"),
    replacement_text,
}));

// If we see preview-related syntax in our content, we will need the
// backend to render it.
const preview_regexes = [
    // Inline media previews, check for contiguous chars ending in
    // media suffix. To keep the below regexes simple, split them out
    // for the end-of-message case.
    /(?:\.bmp|\.gif|\.jpg|\.jpeg|\.png|\.webp|\.mp4|\.webm|\.aac|\.flac|\.mp3|\.mpeg|\.wav)\)?(\s+|$)/m,

    // YouTube links are given previews.
    /youtube\.com\//,
];

function contains_preview_link(content: string): boolean {
    return preview_regexes.some((re) => re.test(content));
}

function contains_topic_wildcard_mention(content: string): boolean {
    // Only the server checks whether the user may mention @topic, so
    // a message with it should not be echoed and then fail.
    return content.includes("@**topic**");
}

// Whether the content may contain syntax that only the backend
// Markdown processor can correctly handle.
export function contains_backend_only_syntax(content: string): boolean {
    return contains_preview_link(content) || contains_topic_wildcard_mention(content);
}

export function is_status_message(raw_content: string): boolean {
    return raw_content.startsWith("/me ");
}

export function translate_emoticons_to_names(src: string): string {
    // Translates emoticons in a string to their colon syntax.
    let translated = src;
    // From composebox_typeahead.
    const terminal_symbols = ",.;?!()[] \"'\n\t";
    const symbols_except_space = terminal_symbols.replace(" ", "");

    for (const {regex, replacement_text} of emoticon_translations) {
        translated = translated.replace(
            regex,
            (match, _capture_group, offset: number, str: string) => {
                const prev_char = str[offset - 1];
                const next_char = str[offset + match.length];

                const non_space_at_start =
                    prev_char !== undefined && symbols_except_space.includes(prev_char);
                const non_space_at_end =
                    next_char !== undefined && symbols_except_space.includes(next_char);
                const valid_start = prev_char === undefined || terminal_symbols.includes(prev_char);
                const valid_end = next_char === undefined || terminal_symbols.includes(next_char);

                if (non_space_at_start && non_space_at_end) {
                    // Hello!:)?
                    return match;
                }
                if (valid_start && valid_end) {
                    return replacement_text;
                }
                return match;
            },
        );
    }

    return translated;
}

function make_emoji_span(codepoint: string, title: string, alt_text: string): string {
    return `<span aria-label="${escape_html(title)}" class="emoji emoji-${escape_html(
        codepoint,
    )}" role="img" title="${escape_html(title)}">${escape_html(alt_text)}</span>`;
}

function handle_unicode_emoji(unicode_emoji: string, helpers: MarkdownHelpers): string {
    // We want to avoid turning things like arrows (↔) and keycaps
    // (numbers in boxes) into qualified emoji (images). More
    // specifically, we skip anything with text in the second column
    // of https://unicode.org/Public/emoji/1.0/emoji-data.txt.
    if (/^\P{Emoji_Presentation}\u{20E3}?$/u.test(unicode_emoji)) {
        return unicode_emoji;
    }

    // This unqualifies qualified emoji, which helps us make sure we
    // can match both versions.
    const unqualified_unicode_emoji = unicode_emoji.replace(/\u{FE0F}/u, "");

    const codepoint = [...unqualified_unicode_emoji]
        .map((char) => (char.codePointAt(0)?.toString(16) ?? "").padStart(4, "0"))
        .join("-");
    const emoji_name = helpers.get_emoji_name(codepoint);

    if (emoji_name !== undefined) {
        const alt_text = ":" + emoji_name + ":";
        const title = emoji_name.replaceAll("_", " ");
        return make_emoji_span(codepoint, title, alt_text);
    }

    return unicode_emoji;
}

function handle_emoji(emoji_name: string, helpers: MarkdownHelpers): string {
    const alt_text = ":" + emoji_name + ":";
    const title = emoji_name.replaceAll("_", " ");

    // Custom emoji, served by URL, take precedence over Unicode
    // emoji. Text that is neither stays as typed.
    const emoji_url = helpers.get_realm_emoji_url(emoji_name);

    if (emoji_url !== undefined) {
        return `<img alt="${escape_html(alt_text)}" class="emoji" src="${escape_html(
            emoji_url,
        )}" title="${escape_html(title)}">`;
    }

    const codepoint = helpers.get_emoji_codepoint(emoji_name);
    if (codepoint !== undefined) {
        return make_emoji_span(codepoint, title, alt_text);
    }

    return alt_text;
}

// ISO 8601 times, such as the compose box's time picker inserts.
const iso_time_re = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;

function handle_timestamp(time_string: string): string {
    // The server parses times with dateutil, which accepts much that
    // Date does not, and reads a time without a time zone as UTC,
    // where Date reads it as local time. So only ISO 8601 times are
    // rendered here.
    const match = iso_time_re.exec(time_string);
    if (match === null) {
        throw new BackendOnlySyntaxError();
    }
    const has_time = time_string.includes("T");
    const time = new Date(has_time && match[1] === undefined ? time_string + "Z" : time_string);
    if (Number.isNaN(time.getTime()) || time.getTime() < 0) {
        throw new BackendOnlySyntaxError();
    }

    // Render the time without milliseconds.
    const iso_time = time.toISOString().split(".", 1)[0] + "Z";
    return `<time datetime="${escape_html(iso_time)}">${escape_html(time_string)}</time>`;
}

function handle_stream(stream_name: string, helpers: MarkdownHelpers): string {
    const stream = helpers.get_stream_by_name(stream_name);
    const href = helpers.stream_hash(stream.stream_id);
    return `<a class="stream" data-stream-id="${escape_html(
        stream.stream_id.toString(),
    )}" href="/${escape_html(href)}">#${escape_html(stream.name)}</a>`;
}

// As Zulip's topic_link.hbs and channel_message_link.hbs templates.
function topic_link_text(stream_name: string, topic: string, helpers: MarkdownHelpers): string {
    const topic_display_name_html = escape_html(helpers.get_topic_display_name(topic));
    const topic_html =
        topic === ""
            ? `<span class="empty-topic-display">${topic_display_name_html}</span>`
            : topic_display_name_html;
    return `#${escape_html(stream_name)} &gt; ${topic_html}`;
}

function handle_stream_topic(
    stream_name: string,
    topic: string,
    helpers: MarkdownHelpers,
): string | undefined {
    const stream = helpers.get_stream_by_name(stream_name);
    if (topic !== "" && helpers.is_empty_topic_only_channel(stream.stream_id)) {
        // This channel only allows the empty topic, so a non-empty
        // topic can never exist in it; don't linkify it.
        return undefined;
    }
    const href = helpers.stream_topic_hash(stream.stream_id, topic);
    return `<a class="stream-topic" data-stream-id="${escape_html(
        stream.stream_id.toString(),
    )}" href="${escape_html(href)}">${topic_link_text(stream.name, topic, helpers)}</a>`;
}

function handle_stream_topic_message(
    stream_name: string,
    topic: string,
    message_id: number,
    helpers: MarkdownHelpers,
): string | undefined {
    const stream = helpers.get_stream_by_name(stream_name);
    if (topic !== "" && helpers.is_empty_topic_only_channel(stream.stream_id)) {
        return undefined;
    }
    const href = helpers.stream_topic_hash(stream.stream_id, topic) + "/near/" + message_id;
    return `<a class="message-link" href="${escape_html(href)}">${topic_link_text(
        stream.name,
        topic,
        helpers,
    )} @ 💬</a>`;
}

function or_backend_only(html: string | undefined): string {
    if (html === undefined) {
        throw new BackendOnlySyntaxError();
    }
    return html;
}

function disable_markdown_regex(rules: Record<string, RegExpOrStub>, name: string): void {
    rules[name] = {
        exec(_: string) {
            return null;
        },
    };
}

// Disable headings made by underlining; we only keep the # Heading
// format.
disable_markdown_regex(marked.Lexer.rules.tables, "lheading");

// Disable __strong__ (keeping **strong**).
marked.InlineLexer.rules.zulip["strong"] = /^\*\*([\S\s]+?)\*\*(?!\*)/;

// Make sure <del> syntax matches the backend processor.
marked.InlineLexer.rules.zulip["del"] = /^(?!<~)~~([^~]+)~~(?!~)/;

// Disable _emphasis_ (keeping *emphasis*). As the backend's
// EMPHASIS_RE: the only stars inside are those of whole **strong**
// parts, which the backend renders first. The second group is the last
// character or part, as marked joins the two.
marked.InlineLexer.rules.zulip["em"] =
    /^\*(?!\s)((?:\*\*[^\n*]+\*\*|[^\n*^])*)(\*\*[^\n*]+\*\*|[^\s*^])\*/;

// The backend has no backslash escapes, so the backslash stays. It
// only keeps a backtick from starting code.
marked.InlineLexer.rules.zulip["escape"] = /^(\\`)/;

// As the backend's BACKTICK_RE. marked's own pattern takes minutes for
// a backtick before thousands of spaces, or thousands of backticks:
// this one looks for a closing backtick first.
marked.InlineLexer.rules.zulip["code"] = /^(?=`+[^`]+`)(`+)([\S\s]*?[^`])\1(?!`)/;

// As the backend, count brackets that open and close within a URL as
// part of it, and leave out a ! or ? after it.
marked.InlineLexer.rules.zulip["url"] =
    /^(https?:\/\/(?:\([^\s()<]*\)|\((?![^\s()<]*\))|[^\s()<])*(?:\([^\s()<]*\)|[^\s!"'(),.:;<?\]]))/;

// Disable autolink as (a) it is not used in our backend and (b) it
// interferes with @mentions.
disable_markdown_regex(marked.InlineLexer.rules.zulip, "autolink");

// Returns the HTML and flags of a message's Markdown, or undefined
// if only the server can render it.
export function parse(raw_content: string, helpers: MarkdownHelpers): ParseResult | undefined {
    let mentioned = false;
    let mentioned_group = false;
    let mentioned_stream_wildcard = false;
    let mentioned_topic_wildcard = false;

    const renderer = new marked.Renderer();

    // No <code> around our code blocks; instead a codehilite <div>,
    // and no class-specific highlighting.
    renderer.code = (code: string): string => wrap_code(code) + "\n\n";

    const old_link = renderer.link;
    renderer.link = (href: string, title: string, text: string): string => {
        // The server percent-encodes spaces in link URLs; see
        // sanitize_url.
        const encoded_href = href.replaceAll(" ", "%20");
        // Prohibit empty links.
        return old_link.call(renderer, encoded_href, title, text.trim() ? text : encoded_href);
    };

    // Put a newline after a <br> in the generated HTML to match
    // Markdown.
    renderer.br = () => "<br>\n";

    function user_mention_handler(mention: string, silently: boolean): string | undefined {
        if (
            mention === "all" ||
            mention === "everyone" ||
            mention === "stream" ||
            mention === "channel"
        ) {
            let classes;
            let display_text;
            if (silently) {
                classes = "user-mention channel-wildcard-mention silent";
                display_text = mention;
            } else {
                mentioned_stream_wildcard = true;
                display_text = "@" + mention;
                classes = "user-mention channel-wildcard-mention";
            }

            return `<span class="${classes}" data-user-id="*">${escape_html(display_text)}</span>`;
        }
        if (mention === "topic") {
            let classes;
            let display_text;
            if (silently) {
                classes = "topic-mention silent";
                display_text = mention;
            } else {
                mentioned_topic_wildcard = true;
                display_text = "@" + mention;
                classes = "topic-mention";
            }

            return `<span class="${classes}">${escape_html(display_text)}</span>`;
        }

        let user_id;

        // For the @**user|id** and @**|id** syntax, which tells
        // apart users with the same name.
        const match = /^(.+)?\|(\d+)$/.exec(mention);
        if (match) {
            const full_name = match[1];
            user_id = Number.parseInt(match[2]!, 10);
            if (
                full_name === undefined
                    ? !helpers.is_valid_user_id(user_id)
                    : !helpers.is_valid_full_name_and_user_id(full_name, user_id)
            ) {
                // A mistyped mention may still name a user.
                user_id = undefined;
            }
        }

        user_id ??= helpers.get_user_id_from_name(mention);

        if (user_id === undefined) {
            // Users may hand-type mentions with a typo in the name.
            return undefined;
        }

        // If I mention "@aLiCe sMITH", I still want "Alice Smith" to
        // show in the pill.
        let display_text = helpers.get_actual_name_from_user_id(user_id) ?? "";
        let classes;
        if (silently) {
            classes = "user-mention silent";
        } else {
            if (helpers.my_user_id() === user_id) {
                mentioned = true;
            }
            classes = "user-mention";
            display_text = "@" + display_text;
        }

        return `<span class="${classes}" data-user-id="${escape_html(
            user_id.toString(),
        )}">${escape_html(display_text)}</span>`;
    }

    function group_mention_handler(name: string, silently: boolean): string | undefined {
        const group = helpers.get_user_group_from_name(name);
        if (group === undefined) {
            return undefined;
        }
        let display_text;
        let classes;
        if (silently) {
            display_text = group.name;
            classes = "user-group-mention silent";
        } else {
            display_text = "@" + group.name;
            classes = "user-group-mention";
            if (helpers.is_member_of_user_group(group.id, helpers.my_user_id())) {
                mentioned_group = true;
            }
        }

        return `<span class="${classes}" data-user-group-id="${escape_html(
            group.id.toString(),
        )}">${escape_html(display_text)}</span>`;
    }

    function silenced_mention_handler(quote: string): string {
        // Silence quoted personal and channel wildcard mentions.
        quote = quote.replaceAll(
            /(<span class="user-mention( channel-wildcard-mention)?)(" data-user-id="(\d+|\*)">)@/g,
            "$1 silent$3",
        );

        // Silence quoted topic wildcard mentions.
        quote = quote.replaceAll(/(<span class="topic-mention)(">)@/g, "$1 silent$2");

        // Silence quoted user group mentions.
        quote = quote.replaceAll(
            /(<span class="user-group-mention)(" data-user-group-id="\d+">)@/g,
            "$1 silent$2",
        );

        // A mention inside a quote does not mention anyone. This
        // parser cannot tell which mentions are outside the quote,
        // so clear the flags, and let the server's rendering set
        // them.
        mentioned = false;
        mentioned_group = false;
        mentioned_stream_wildcard = false;
        mentioned_topic_wildcard = false;
        return quote;
    }

    const linkifiers = helpers
        .get_linkifiers()
        ?.map((linkifier) => make_marked_linkifier(linkifier));
    if (linkifiers === undefined) {
        return undefined;
    }

    const options: MarkedOptions = {
        get_linkifier_regexes: () => linkifiers,
        linkifierHandler: (_regex, matcher) => matcher.url(),
        emojiHandler: (emoji_name) => handle_emoji(emoji_name, helpers),
        unicodeEmojiHandler: (unicode_emoji) => handle_unicode_emoji(unicode_emoji, helpers),
        streamHandler: (stream_name) => handle_stream(stream_name, helpers),
        streamTopicHandler: (stream_name, topic) =>
            handle_stream_topic(stream_name, topic, helpers),
        streamTopicMessageHandler: (stream_name, topic, message_id) =>
            handle_stream_topic_message(stream_name, topic, message_id, helpers),
        texHandler: (tex, full_match) => or_backend_only(render_inline_tex(tex, full_match)),
        timestampHandler: handle_timestamp,
        userMentionHandler: user_mention_handler,
        groupMentionHandler: group_mention_handler,
        silencedMentionHandler: silenced_mention_handler,
        gfm: true,
        tables: true,
        breaks: true,
        pedantic: false,
        sanitize: true,
        smartLists: true,
        smartypants: false,
        zulip: true,
        renderer,
        preprocessors: [
            (src) =>
                process_fenced_code(src, {
                    // This generated HTML is safe to not escape.
                    stash: (html) => marked.stashHtml(html, true),
                    render_tex: (tex) => or_backend_only(render_tex_block(tex)),
                }),
            (src) =>
                helpers.should_translate_emoticons() ? translate_emoticons_to_names(src) : src,
        ],
    };

    let content;
    try {
        // Our Python-Markdown processor appends two \n\n to input.
        content = marked(raw_content + "\n\n", options).trim();
    } catch (error) {
        if (error instanceof BackendOnlySyntaxError) {
            return undefined;
        }
        throw error;
    }

    // Messages the user sent are always read.
    const flags = ["read"];
    if (mentioned || mentioned_group) {
        flags.push("mentioned");
    }
    if (mentioned_stream_wildcard) {
        flags.push("stream_wildcard_mentioned");
    }
    if (mentioned_topic_wildcard) {
        flags.push("topic_wildcard_mentioned");
    }

    return {content, flags};
}
