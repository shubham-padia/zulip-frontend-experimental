// Renders a message the user sent, for its local echo, as zulip/zulip's
// web/src/echo.ts and web/src/markdown_config.ts (Apache-2.0) do.
// The server's rendering replaces it when the message arrives.

import {get_user_group_mentions, is_empty_topic_only_channel} from "../compose/compose_validate.ts";
import type {ServerEmojiData} from "../emoji/emoji_data.ts";
import {zulip_emoji} from "../emoji/emoji_data.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {is_mentioned} from "../state/messages.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, Linkifier, Message} from "../state/types.ts";
import {is_user_group_mention_disallowed, is_user_in_setting_group} from "../state/user_groups.ts";
import {escape_html} from "../util.ts";

import type {MarkdownHelpers} from "./markdown.ts";
import {
    BackendOnlySyntaxError,
    contains_backend_only_syntax,
    is_status_message,
    parse,
} from "./markdown.ts";

export type LocalEcho = Pick<
    Message,
    | "content"
    | "is_me_message"
    | "is_mentioned"
    | "is_stream_wildcard_mentioned"
    | "is_topic_wildcard_mentioned"
>;

// Each emoji's code, by each of its names, for each server's data.
const codes_by_name = new WeakMap<ServerEmojiData, Map<string, string>>();

function emoji_code_by_name(server_emoji_data: ServerEmojiData): Map<string, string> {
    let codes = codes_by_name.get(server_emoji_data);
    if (codes === undefined) {
        codes = new Map();
        for (const [code, names] of Object.entries(server_emoji_data.code_to_names)) {
            for (const name of names) {
                codes.set(name, code);
            }
        }
        codes_by_name.set(server_emoji_data, codes);
    }
    return codes;
}

// A linkifier's pattern as a JavaScript regular expression, which
// matches wherever re2 would. Undefined if it has syntax that
// JavaScript lacks.
function linkifier_regex(pattern: string): RegExp | undefined {
    const source = pattern.replaceAll("(?P<", "(?<");
    try {
        // Unicode mode understands re2's \pL and \x{NNNN}.
        return new RegExp(
            source
                .replaceAll(/\\x\{([\da-fA-F]+)\}/g, String.raw`\u{$1}`)
                .replaceAll(/\\([pP])([A-Za-z])/g, "\\$1{$2}"),
            "u",
        );
    } catch {
        // Unicode mode rejects some syntax that re2 accepts, such as
        // the escape \_.
    }
    // Without Unicode mode, \pL and \x{NNNN} would match other text.
    if (/\\[pPx]/.test(source)) {
        return undefined;
    }
    try {
        return new RegExp(source);
    } catch {
        return undefined;
    }
}

// Whether a linkifier might link some of the content. The server
// adds boundaries around each pattern, so a pattern matching
// without them is a superset of what the server links.
function may_match_linkifier(content: string, linkifiers: readonly Linkifier[]): boolean {
    return linkifiers.some(({pattern}) => linkifier_regex(pattern)?.test(content) ?? true);
}

// As Zulip's echo.is_slash_command: a command, such as /poll, which
// the server turns into a widget.
function is_slash_command(content: string): boolean {
    return !content.startsWith("/me") && content.startsWith("/");
}

function make_helpers(
    state: AppState,
    server_emoji_data: ServerEmojiData | undefined,
): MarkdownHelpers {
    const url_context = make_narrow_url_context(state);

    function users_named(full_name: string): number[] {
        const key = full_name.toLowerCase();
        return Object.values(state.users)
            .filter((user) => user.full_name.toLowerCase() === key)
            .map((user) => user.user_id);
    }

    function require_emoji_data(): ServerEmojiData {
        if (server_emoji_data === undefined) {
            throw new BackendOnlySyntaxError();
        }
        return server_emoji_data;
    }

    return {
        get_actual_name_from_user_id: (user_id) => state.users[user_id]?.full_name,
        get_user_id_from_name(full_name) {
            const user_ids = users_named(full_name);
            if (user_ids.length === 0) {
                // The client may not know every user, so the server
                // may find one.
                throw new BackendOnlySyntaxError();
            }
            // Users with the same name need the @**name|id** syntax.
            return user_ids.length === 1 ? user_ids[0] : undefined;
        },
        is_valid_full_name_and_user_id: (full_name, user_id) =>
            state.users[user_id]?.full_name === full_name,
        my_user_id: () => state.current_user_id,
        is_valid_user_id: (user_id) => state.users[user_id] !== undefined,

        get_user_group_from_name(name) {
            const key = name.toLowerCase();
            const group = Object.values(state.user_groups).find(
                (group) => group.name.toLowerCase() === key,
            );
            if (group === undefined) {
                return undefined;
            }
            // A mention of a deactivated group is the server's to
            // decide.
            if (group.deactivated) {
                throw new BackendOnlySyntaxError();
            }
            return {id: group.id, name: group.name};
        },
        is_member_of_user_group: (group_id, user_id) =>
            is_user_in_setting_group(group_id, user_id, state),

        get_stream_by_name(name) {
            const stream_id = url_context.channel_id_by_name(name);
            if (stream_id === undefined) {
                // The state has only subscribed channels; the server
                // links others the user can see.
                throw new BackendOnlySyntaxError();
            }
            return {stream_id, name: state.channels[stream_id]!.name};
        },
        is_empty_topic_only_channel: (stream_id) =>
            is_empty_topic_only_channel(state.channels[stream_id], state.realm),
        stream_hash: (stream_id) =>
            narrow_to_hash({kind: "channel", channel_id: stream_id}, url_context),
        stream_topic_hash: (stream_id, topic) =>
            narrow_to_hash({kind: "topic", channel_id: stream_id, topic}, url_context),
        get_topic_display_name: (topic) =>
            topic === "" ? state.realm.realm_empty_topic_display_name : topic,

        should_translate_emoticons: () => state.user_settings.translate_emoticons,

        get_emoji_name: (codepoint) => require_emoji_data().code_to_names[codepoint]?.[0],
        get_emoji_codepoint: (emoji_name) =>
            emoji_code_by_name(require_emoji_data()).get(emoji_name),
        get_realm_emoji_url(emoji_name) {
            if (zulip_emoji.is_realm_emoji && emoji_name === zulip_emoji.name) {
                return zulip_emoji.url;
            }
            return Object.values(state.realm_emoji).find(
                (emoji) => !emoji.deactivated && emoji.name === emoji_name,
            )?.source_url;
        },
    };
}

// As the web app's echo.contains_disallowed_user_group_mention: the
// server rejects such a message, so it gets no rendered echo. A
// silent mention needs no permission.
function contains_disallowed_user_group_mention(content: string, state: AppState): boolean {
    return get_user_group_mentions(content).some((name) =>
        is_user_group_mention_disallowed(name, state),
    );
}

// The local echo of a message the user sent with this Markdown
// content, rendered as the server would, or undefined if only the
// server can render it. server_emoji_data is the data at the realm's
// server_emoji_data_url, if it has loaded; without it, only messages
// without Unicode emoji render.
export function render_local_echo(
    raw_content: string,
    state: AppState,
    server_emoji_data: ServerEmojiData | undefined,
): LocalEcho | undefined {
    if (
        contains_backend_only_syntax(raw_content) ||
        is_slash_command(raw_content) ||
        contains_disallowed_user_group_mention(raw_content, state) ||
        may_match_linkifier(raw_content, state.realm_linkifiers)
    ) {
        return undefined;
    }
    const result = parse(raw_content, make_helpers(state, server_emoji_data));
    if (result === undefined) {
        return undefined;
    }
    return {
        content: result.content,
        is_me_message: is_status_message(raw_content),
        is_mentioned: is_mentioned(result.flags),
        is_stream_wildcard_mentioned: result.flags.includes("stream_wildcard_mentioned"),
        is_topic_wildcard_mentioned: result.flags.includes("topic_wildcard_mentioned"),
    };
}

// A local echo of the content as plain text, for a message that
// only the server can render.
export function plain_text_local_echo(raw_content: string): LocalEcho {
    return {
        content: `<p>${escape_html(raw_content).replaceAll("\n", "<br>\n")}</p>`,
        is_me_message: false,
        is_mentioned: false,
        is_stream_wildcard_mentioned: false,
        is_topic_wildcard_mentioned: false,
    };
}
