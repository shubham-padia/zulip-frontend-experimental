// What the compose box's typeahead suggests for the text before the
// cursor, and the text it inserts for a suggestion: mentions,
// channel and topic links, emoji, code block languages and slash
// commands. Ported from zulip/zulip's web/src/composebox_typeahead.ts
// (Apache-2.0), so that it inserts exactly the syntax the web app
// inserts.

import {has_content_access} from "../channels/channel_permissions.ts";
import type {EmojiData} from "../emoji/emoji_data.ts";
import type {EmojiItem, EmojiSuggestion} from "../emoji/emoji_matching.ts";
import {
    get_emoji_collection,
    get_emoji_matcher,
    make_frequently_used_matcher,
    sort_emojis,
} from "../emoji/emoji_matching.ts";
import {$t} from "../i18n.ts";
import type {NarrowUrlContext} from "../narrow_url.ts";
import {get_mention_syntax} from "../people.ts";
import {
    get_channel_info,
    get_default_code_block_language,
    get_unsorted_subs,
} from "../state/channel_info.ts";
import {get_sub_by_name} from "../state/find_by_name.ts";
import {is_empty_topic_only_channel} from "../state/topics_policy.ts";
import type {AppState, Channel, ChannelInfo} from "../state/types.ts";
import {
    get_stream_link_syntax,
    get_stream_topic_link_syntax,
    unescape_markdown_syntax_characters,
    will_produce_broken_stream_topic_link,
} from "../topic_link_syntax.ts";
import {get_final_topic_display_name} from "../topics.ts";
import type {SectionedMention} from "../typeahead/mention_sections.ts";
import {get_conversation_user_ids, section_mentions} from "../typeahead/mention_sections.ts";
import type {GroupItem, PersonItem, Recency} from "../typeahead/people_ranking.ts";
import {MAX_ITEMS, get_recent_topic_names} from "../typeahead/people_ranking.ts";
import type {SuggestionState} from "../typeahead/person_suggestions.ts";
import {get_person_suggestions} from "../typeahead/person_suggestions.ts";
import {clean_query_lowercase, sorter} from "../typeahead/typeahead.ts";
import type {SlashCommand} from "../typeahead/typeahead_helper.ts";
import {
    get_language_matcher,
    get_language_names,
    get_slash_matcher,
    get_stream_matcher,
    get_topic_matcher,
    sort_languages,
    sort_slash_commands,
    sort_streams,
} from "../typeahead/typeahead_helper.ts";
import {lower_same} from "../util.ts";

// A topic name is at most 60 characters, so a "#**channel>topic"
// token is never much longer than this.
const MAX_LOOKBACK_FOR_TYPEAHEAD_COMPLETION = 60 + 6 + 20;

// Finds the token being typed at the end of the text, such as
// "@alic" or "#Veron": it starts after whitespace or punctuation, or
// at the start of the text. A code fence must start a line, and a
// slash command the message.
export function tokenize_compose_str(s: string): string {
    const min_i = Math.max(0, s.length - MAX_LOOKBACK_FOR_TYPEAHEAD_COMPLETION);
    for (let i = s.length - 1; i >= min_i; i -= 1) {
        switch (s[i]) {
            case "`":
            case "~":
                if (i === 2) {
                    return s;
                }
                if (i > 2 && s[i - 3] === "\n") {
                    return s.slice(i - 2);
                }
                break;
            case "/":
                if (i === 0) {
                    return s;
                }
                break;
            case "#":
            case "@":
            case ":":
            case "_":
                if (i === 0) {
                    return s;
                }
                if (/[\s"'(/<[{]/.test(s[i - 1]!)) {
                    return s.slice(i);
                }
                break;
            case "<":
                if (s.startsWith("<time", i)) {
                    return s.slice(i);
                }
                break;
        }
    }
    return "";
}

// As the web app, the commands for the theme are suggested only in
// development, though they work everywhere.
export function get_slash_commands(is_development: boolean): SlashCommand[] {
    const development_commands: SlashCommand[] = [
        {
            name: "dark",
            aliases: "night",
            placeholder: "",
            info: $t({defaultMessage: "Switch to the dark theme"}),
        },
        {
            name: "light",
            aliases: "day",
            placeholder: "",
            info: $t({defaultMessage: "Switch to light theme"}),
        },
    ];
    return [
        ...(is_development ? development_commands : []),
        {
            name: "me",
            aliases: "",
            placeholder: $t({defaultMessage: "is …"}),
            info: $t({defaultMessage: "Action message"}),
        },
        {
            name: "poll",
            aliases: "",
            placeholder: $t({defaultMessage: "Question"}),
            info: $t({defaultMessage: "Create a poll"}),
        },
        {
            name: "todo",
            aliases: "",
            placeholder: $t({defaultMessage: "Task list"}),
            info: $t({defaultMessage: "Create a collaborative to-do list"}),
        },
    ];
}

export type ComposeTypeaheadState = SuggestionState &
    Pick<
        AppState,
        | "unsubscribed_channels"
        | "archived_channels"
        | "channel_ids_by_old_name"
        | "topics"
        | "page_params"
    >;

export type ComposeTypeaheadContext = {
    state: ComposeTypeaheadState;
    // Undefined until the server's emoji data loads.
    emoji_data: EmojiData | undefined;
    frequently_used_emojis: EmojiItem[];
    recency: Recency;
    url_context: NarrowUrlContext;
    // The channel and topic the message goes to, if any.
    channel_id: number | undefined;
    topic: string | undefined;
    // The recipients, for a direct message.
    dm_user_ids: number[] | undefined;
    // Whether the typeahead is open. Some suggestions only continue
    // an open typeahead.
    shown: boolean;
};

export type TopicSuggestion = {
    type: "topic_list";
    channel: ChannelInfo | Channel;
    topic: string;
    // The first item, for a link to the channel itself.
    is_channel_link: boolean;
    // A topic that does not exist yet.
    is_new_topic: boolean;
    // How the link was started: "#**", "#>" or "[#".
    used_syntax_prefix: string;
};

// Emoji come as sort_emojis sorts them: the one with exactly the name
// that was typed, those the user uses often, and the rest.
export type EmojiSection = "exact" | "frequently_used" | "other";

export type ComposeSuggestion =
    | TopicSuggestion
    | {type: "emoji"; emoji: EmojiSuggestion; section: EmojiSection}
    | (SectionedMention & {type: "mention"; is_silent: boolean})
    | {type: "slash"; command: SlashCommand}
    | {type: "stream"; channel: ChannelInfo | Channel}
    | {type: "syntax"; language: string}
    // Opens the time picker, rather than inserting text.
    | {type: "time_jump"}
    | {type: "topic_jump"};

export type Completing =
    | "emoji"
    | "mention"
    | "silent_mention"
    | "slash"
    | "stream"
    | "syntax"
    | "time_jump"
    | "topic_jump"
    | "topic_list";

export type Completion = {
    completing: Completing;
    // The query after the trigger, such as "alic" for "@alic".
    token: string;
    items: ComposeSuggestion[];
};

// As in the web app, a typeahead only starts before whitespace,
// punctuation or the end of the text, not in the middle of a word.
const terminal_symbols = ",.;?!()[]> \u{A0}\"'\n\t";

// "<time", also with some or all of a time after it.
const time_jump_regex = /<time(:([^>]*?)>?)?$/;

function filter_mention_name(current_token: string): string | undefined {
    let token = current_token;
    if (token.startsWith("**")) {
        token = token.slice(2);
    } else if (token.startsWith("*")) {
        token = token.slice(1);
    }
    if (token.includes("*") || token.startsWith(" ")) {
        return undefined;
    }
    return token;
}

function starts_with_terminating_punctuation(tokens: RegExpExecArray | null): boolean {
    return /^\p{P}/u.test(tokens?.at(-1) ?? "");
}

function get_topic_candidates(
    before: string,
    context: ComposeTypeaheadContext,
): Completion | undefined {
    // A "#**channel** >" link, followed by ">": the typeahead turns
    // it into "#**channel>" to start a topic.
    if (/#\*\*([^*>]+)\*\*\s?>$/.test(before) || /\[#([^*>]+)]\(#[^)]*\)\s>$/.test(before)) {
        return {completing: "topic_jump", token: ">", items: [{type: "topic_jump"}]};
    }

    const partial_stream_topic_tokens = /#\*\*([^*>]+)>([^*\n]*)$/.exec(before);
    // "#>topic" links to a topic of the channel the message goes to.
    const topic_shortcut_tokens = /#(>)([^*\n]*)$/.exec(before);
    const partial_fallback_tokens = /(\[#)([^*>]+)]\(#[^)]*\)>([^*\n]*)$/.exec(before);
    // A complete channel link continues an open typeahead with
    // topics, after a channel was picked.
    let complete_link_tokens = context.shown
        ? /#\*\*([^*>]+)\*\*((?!\s)[^*>\n]*)$/.exec(before)
        : null;
    let complete_fallback_tokens = context.shown
        ? /(\[#)([^*>]+)]\(#[^)]*\)((?!\s)[^*>\n]*)$/.exec(before)
        : null;
    if (starts_with_terminating_punctuation(complete_link_tokens)) {
        complete_link_tokens = null;
    }
    if (starts_with_terminating_punctuation(complete_fallback_tokens)) {
        complete_fallback_tokens = null;
    }
    const tokens =
        partial_stream_topic_tokens ??
        topic_shortcut_tokens ??
        partial_fallback_tokens ??
        complete_link_tokens ??
        complete_fallback_tokens;
    if (tokens === null) {
        return undefined;
    }
    const is_complete_channel_link =
        tokens === complete_link_tokens || tokens === complete_fallback_tokens;

    let channel: ChannelInfo | undefined;
    let used_syntax_prefix = "#**";
    let token: string;
    if (tokens[1] === ">") {
        used_syntax_prefix = "#>";
        channel =
            context.channel_id === undefined
                ? undefined
                : get_channel_info(context.state, context.channel_id);
        token = tokens[2]!;
    } else if (tokens[1] === "[#") {
        used_syntax_prefix = "[#";
        channel = get_sub_by_name(unescape_markdown_syntax_characters(tokens[2]!), context.state);
        token = tokens[3]!;
    } else {
        channel = get_sub_by_name(tokens[1]!, context.state);
        token = tokens[2]!;
    }
    const completion: Completion = {completing: "topic_list", token, items: []};
    if (token.startsWith(" ") || channel === undefined) {
        return completion;
    }
    const realm = context.state.realm;
    const make_item = (
        topic: string,
        is_channel_link: boolean,
        is_new_topic: boolean,
    ): TopicSuggestion => ({
        type: "topic_list",
        channel,
        topic,
        is_channel_link,
        is_new_topic,
        used_syntax_prefix,
    });
    if (is_empty_topic_only_channel(channel, realm)) {
        // The user must type ">" to reach the only topic, the empty
        // topic, of such a channel.
        if (!is_complete_channel_link) {
            completion.items = [make_item("", false, false)];
        }
        return completion;
    }
    const topics = get_recent_topic_names(context.state, () => context.recency, channel.stream_id);
    const is_new_topic = token !== "" && topics.every((topic) => !lower_same(topic, token));
    if (is_new_topic) {
        topics.push(token);
    }
    const matcher = get_topic_matcher(token, realm);
    const items: ComposeSuggestion[] = sorter(
        token,
        topics.filter((topic) => matcher(topic)),
        (topic) => get_final_topic_display_name(topic, realm),
    ).map((topic) => make_item(topic, false, is_new_topic && topic === token));
    if (token === "") {
        items.unshift(make_item(channel.name, true, false));
    }
    completion.items = items;
    return completion;
}

// The suggestions for the text before and after the cursor, or
// undefined when the cursor is not after a token to complete. A
// completion with no items still tells the controller to close. As
// in the web app, it has at most MAX_ITEMS items, the best ones.
export function get_candidates(
    before: string,
    after: string,
    context: ComposeTypeaheadContext,
): Completion | undefined {
    const completion = get_all_candidates(before, after, context);
    if (completion !== undefined && completion.items.length > MAX_ITEMS) {
        completion.items = completion.items.slice(0, MAX_ITEMS);
    }
    return completion;
}

function get_all_candidates(
    before: string,
    after: string,
    context: ComposeTypeaheadContext,
): Completion | undefined {
    let current_token = tokenize_compose_str(before);
    if (current_token === "") {
        return undefined;
    }
    if (after !== "" && !terminal_symbols.includes(after[0]!)) {
        return undefined;
    }

    const syntax_token = current_token.slice(0, 3);
    if (syntax_token === "```" || syntax_token === "~~~") {
        // Only after a language starts, unless the typeahead is open.
        if (current_token.length === 3 && !context.shown) {
            return undefined;
        }
        current_token = current_token.slice(3);
        if (current_token === " ") {
            return undefined;
        }
        if (current_token.startsWith(" ")) {
            current_token = current_token.slice(1);
        }
        const default_language = get_default_code_block_language(context.state, context.channel_id);
        const language_list = get_language_names();
        if (default_language !== "") {
            language_list.unshift(default_language);
        }
        const matcher = get_language_matcher(current_token);
        return {
            completing: "syntax",
            token: current_token,
            items: sort_languages(
                language_list.filter((language) => matcher(language)),
                current_token,
                default_language,
            ).map((language) => ({type: "syntax", language})),
        };
    }

    if (current_token.startsWith(":")) {
        // Not emoticons such as :P or :-p, nor a lone colon.
        if (
            /^:-.?$/.test(current_token) ||
            /^:[^+a-z]?$/.test(current_token) ||
            current_token[1] === " "
        ) {
            return undefined;
        }
        const token = current_token.slice(1);
        const matcher = get_emoji_matcher(token);
        const collection =
            context.emoji_data === undefined ? [] : get_emoji_collection(context.emoji_data);
        const is_frequently_used = make_frequently_used_matcher(
            token,
            context.frequently_used_emojis,
        );
        const get_section = (emoji: EmojiSuggestion): EmojiSection => {
            if (is_frequently_used(emoji)) {
                return "frequently_used";
            }
            return emoji.emoji_name === token.replaceAll(" ", "_").toLowerCase()
                ? "exact"
                : "other";
        };
        return {
            completing: "emoji",
            token,
            items: sort_emojis(
                collection.filter((emoji) => matcher(emoji)),
                token,
                context.frequently_used_emojis,
            ).map((emoji) => ({type: "emoji", emoji, section: get_section(emoji)})),
        };
    }

    if (current_token.startsWith("@")) {
        let token = current_token.slice(1);
        const is_silent = token.startsWith("_");
        if (is_silent) {
            token = token.slice(1);
        }
        const filtered = filter_mention_name(token);
        if (filtered === undefined) {
            return undefined;
        }
        const target = {
            stream_id: context.channel_id,
            topic: context.topic,
            dm_user_ids: context.dm_user_ids,
            subscribers:
                context.channel_id === undefined
                    ? undefined
                    : context.state.channel_subscribers[context.channel_id],
        };
        const conversation_user_ids = get_conversation_user_ids(target, context.recency);
        const items = get_person_suggestions(filtered, context.state, {
            want_broadcast: !is_silent,
            is_dm: context.dm_user_ids !== undefined,
            groups: is_silent ? "silent_mention" : "mention",
            stream_id: context.channel_id,
            topic: context.topic,
            recency: context.recency,
            match_profile_fields: true,
            always_suggested_user_ids: conversation_user_ids,
        });
        const mentions = section_mentions(
            items,
            clean_query_lowercase(filtered),
            target,
            conversation_user_ids,
        );
        return {
            completing: is_silent ? "silent_mention" : "mention",
            token: filtered,
            items: mentions.map((mention) => ({type: "mention", is_silent, ...mention})),
        };
    }

    if (current_token.startsWith("/")) {
        const token = current_token.slice(1);
        const matcher = get_slash_matcher(token);
        return {
            completing: "slash",
            token,
            items: sort_slash_commands(
                get_slash_commands(context.state.page_params.development_environment).filter(
                    (command) => matcher(command),
                ),
                token,
            ).map((command) => ({type: "slash", command})),
        };
    }

    const topic_completion = get_topic_candidates(before, context);
    if (topic_completion !== undefined) {
        return topic_completion;
    }

    if (current_token.startsWith("#")) {
        if (current_token.length === 1) {
            return undefined;
        }
        let token = current_token.slice(1);
        if (token.startsWith("**")) {
            token = token.slice(2);
        }
        if (token.startsWith(" ")) {
            return undefined;
        }
        const matcher = get_stream_matcher(token);
        // As in the web app, also the channels the user could join, and
        // archived ones.
        const channels = get_unsorted_subs(context.state).filter(
            // The name first, as it leaves few of the channels of a large
            // organization to check.
            (channel) => matcher(channel) && has_content_access(context.state, channel),
        );
        return {
            completing: "stream",
            token,
            items: sort_streams(channels, token, context.channel_id).map((channel) => ({
                type: "stream",
                channel,
            })),
        };
    }

    if (time_jump_regex.test(before)) {
        return {completing: "time_jump", token: current_token, items: [{type: "time_jump"}]};
    }
    return undefined;
}

// The moment in the "<time:...>" before the cursor, if it has a valid
// one, for the time picker to start at.
export function typed_time(before_cursor: string): Date | undefined {
    const typed = time_jump_regex.exec(before_cursor)?.[2];
    const time = new Date(typed ?? "");
    return Number.isNaN(time.getTime()) ? undefined : time;
}

// The text after picking a time for the "<time" before the cursor.
export function apply_time(before_cursor: string, after_cursor: string, syntax: string): Insertion {
    const beginning = `${before_cursor.slice(0, before_cursor.lastIndexOf("<time"))}${syntax}`;
    const rest = after_cursor.startsWith(">") ? after_cursor.slice(1) : after_cursor;
    return {
        text: beginning + rest,
        selection_start: beginning.length,
        selection_end: beginning.length,
    };
}

export type Insertion = {
    text: string;
    // The selection after inserting: the cursor, or a placeholder
    // for the user to type over.
    selection_start: number;
    selection_end: number;
};

function mention_text(
    item: PersonItem | GroupItem,
    is_silent: boolean,
    context: ComposeTypeaheadContext,
): string {
    if (item.type === "user_group") {
        return `${is_silent ? "@_*" : "@*"}${item.group.name}* `;
    }
    if (item.type === "broadcast") {
        return `${get_mention_syntax(item.name, undefined, is_silent, context.state)} `;
    }
    const {user} = item;
    // Mentioning the only other person of a direct message notifies
    // them anyway, so the mention is silent, except for bots, which
    // often act on mentions.
    const is_dm_recipient =
        context.dm_user_ids?.length === 1 && context.dm_user_ids[0] === user.user_id;
    const silent = is_silent || (is_dm_recipient && !user.is_bot);
    return `${get_mention_syntax(user.full_name, user.user_id, silent, context.state)} `;
}

// The text after picking a suggestion. With escape, a topic link
// being typed becomes a channel link followed by the typed text.
export function apply_suggestion(
    before_cursor: string,
    after_cursor: string,
    completion: Completion,
    item: ComposeSuggestion,
    context: ComposeTypeaheadContext,
    options: {escape?: boolean; key?: string} = {},
): Insertion {
    let beginning = before_cursor;
    let rest = after_cursor;
    const {token} = completion;
    let highlight: {start: number; end: number} | undefined;
    const selected: ComposeSuggestion =
        completion.completing === "topic_jump" ? {type: "topic_jump"} : item;

    switch (selected.type) {
        case "emoji": {
            const colon = beginning.lastIndexOf(":");
            const needs_space =
                colon !== 0 && beginning[colon - 1] !== " " && beginning[colon - 1] !== "\n";
            beginning = `${beginning.slice(0, -token.length - 1)}${needs_space ? " " : ""}:${selected.emoji.emoji_name}: `;
            break;
        }
        case "mention": {
            beginning = beginning.slice(0, -token.length - 1);
            if (beginning.endsWith("@_*")) {
                beginning = beginning.slice(0, -3);
            } else if (beginning.endsWith("@*") || beginning.endsWith("@_")) {
                beginning = beginning.slice(0, -2);
            } else if (beginning.endsWith("@")) {
                beginning = beginning.slice(0, -1);
            }
            beginning += mention_text(selected.item, selected.is_silent, context);
            break;
        }
        case "slash": {
            const {command} = selected;
            beginning = `${beginning.slice(0, -token.length - 1)}/${command.name} `;
            highlight = {
                start: command.name.length + 2,
                end: command.name.length + 2 + command.placeholder.length,
            };
            beginning += command.placeholder;
            break;
        }
        case "stream": {
            beginning = beginning.slice(0, -token.length - 1);
            if (beginning.endsWith("#*")) {
                beginning = beginning.slice(0, -2);
            }
            const {channel} = selected;
            // In a channel with only the empty topic, ">" asks for the
            // topic link outright.
            if (options.key === ">" && is_empty_topic_only_channel(channel, context.state.realm)) {
                beginning += will_produce_broken_stream_topic_link(channel.name)
                    ? `${get_stream_link_syntax(channel, context.url_context)}>`
                    : `#**${channel.name}>`;
            } else {
                beginning += get_stream_link_syntax(channel, context.url_context);
            }
            break;
        }
        case "syntax": {
            const backticks = beginning.length - token.length;
            beginning = beginning.slice(0, backticks) + selected.language;
            if (selected.language === "spoiler") {
                const placeholder = $t({defaultMessage: "Header"});
                const start = beginning.length + 1;
                beginning += ` ${placeholder}`;
                highlight = {start, end: start + placeholder.length};
            }
            // At the end of the text, close the code block.
            if (rest === "") {
                beginning += "\n";
                rest = `\n${beginning.slice(Math.max(0, backticks - 4), backticks).trim()}`;
            }
            break;
        }
        // The time picker's choice goes through apply_time.
        case "time_jump":
            break;
        case "topic_jump": {
            const index = beginning.lastIndexOf("**");
            beginning =
                index === -1 ? `${beginning.slice(0, -2)}>` : `${beginning.slice(0, index)}>`;
            break;
        }
        case "topic_list": {
            const start = beginning.lastIndexOf(selected.used_syntax_prefix);
            const channel_link = get_stream_link_syntax(selected.channel, context.url_context);
            if (options.escape === true) {
                beginning = `${beginning.slice(0, start)}${channel_link} ${token}`;
                break;
            }
            const link = selected.is_channel_link
                ? channel_link
                : get_stream_topic_link_syntax(
                      selected.channel,
                      selected.topic,
                      get_final_topic_display_name("", context.state.realm),
                      context.url_context,
                  );
            beginning = `${beginning.slice(0, start)}${link} `;
            break;
        }
    }
    return {
        text: beginning + rest,
        selection_start: highlight?.start ?? beginning.length,
        selection_end: highlight?.end ?? beginning.length,
    };
}
