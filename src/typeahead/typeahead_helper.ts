// How typeaheads match and rank channels, topics, code languages and
// slash commands. Ported from zulip/zulip's web/src/typeahead_helper.ts
// and composebox_typeahead.ts (Apache-2.0).

import {is_subscribed_channel} from "../state/channel_info.ts";
import type {Realm} from "../state/realm.ts";
import type {Channel, ChannelInfo} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {remove_diacritics, strcmp} from "../util.ts";

import pygments_data from "./pygments_data.json";
import {
    clean_query_lowercase,
    contains_diacritics,
    query_matches_string_in_order,
    triage,
} from "./typeahead.ts";

// Pygments' languages, by alias, with how popular each is. The
// server generates the same list for the web app.
const languages: Record<string, {priority: number; pretty_name: string} | undefined> =
    pygments_data.langs;

export function get_language_names(): string[] {
    return Object.keys(languages);
}

export function get_language_matcher(query: string): (language: string) => boolean {
    const cleaned = remove_diacritics(query.toLowerCase());
    return (language) => remove_diacritics(language.toLowerCase()).includes(cleaned);
}

// More popular languages first, then by name. A language Pygments
// does not know comes after those it knows.
export function compare_language(lang_a: string, lang_b: string): number {
    const a = languages[lang_a];
    const b = languages[lang_b];
    if (a !== undefined && b !== undefined && a.priority !== b.priority) {
        return b.priority - a.priority;
    }
    if (a === undefined && b !== undefined) {
        return 1;
    }
    if (a !== undefined && b === undefined) {
        return -1;
    }
    return strcmp(lang_a, lang_b);
}

// The organization's default language first when it matches, and
// one alias per language, so "j" offers "javascript" but not also
// "js".
export function sort_languages(
    matches: string[],
    query: string,
    default_language: string,
): string[] {
    const results = triage(query, matches, (x) => x, compare_language);
    const ranked =
        default_language !== "" && results.matches.includes(default_language)
            ? [default_language, ...results.matches, ...results.rest]
            : [...results.matches, ...results.rest];
    const seen = new Set<string>();
    return ranked.filter((language) => {
        const canonical_name = languages[language]?.pretty_name ?? language;
        if (seen.has(canonical_name)) {
            return false;
        }
        seen.add(canonical_name);
        return true;
    });
}

export type SlashCommand = {
    name: string;
    aliases: string;
    // Text inserted after the command and selected, so the user
    // types over it. Empty for a command that takes none.
    placeholder: string;
    info: string;
};

export function get_slash_matcher(query: string): (command: SlashCommand) => boolean {
    const cleaned = clean_query_lowercase(query);
    const should_remove_diacritics = !contains_diacritics(cleaned);
    return (command) =>
        query_matches_string_in_order(cleaned, command.name, " ", should_remove_diacritics) ||
        query_matches_string_in_order(cleaned, command.aliases, " ", should_remove_diacritics);
}

export function sort_slash_commands(matches: SlashCommand[], query: string): SlashCommand[] {
    const results = triage(
        query,
        matches,
        (x) => x.name,
        (a, b) => (a.name < b.name ? -1 : 1),
    );
    return [...results.matches, ...results.rest];
}

export function get_stream_matcher(query: string): (channel: ChannelInfo) => boolean {
    const cleaned = clean_query_lowercase(query);
    const should_remove_diacritics = !contains_diacritics(cleaned);
    return (channel) =>
        query_matches_string_in_order(cleaned, channel.name, " ", should_remove_diacritics);
}

function prefer_true(a: boolean, b: boolean): number {
    return Number(b) - Number(a);
}

// The channel the user is writing to first, and archived ones last.
// Otherwise those they are subscribed to first, in the left sidebar's
// order: pinned ones, then recently active ones, then unmuted ones.
// Then by traffic and name.
export function compare_by_activity(
    channel_a: ChannelInfo | Channel,
    channel_b: ChannelInfo | Channel,
    selected_stream_id: number | undefined,
): number {
    const a = is_subscribed_channel(channel_a) ? channel_a : undefined;
    const b = is_subscribed_channel(channel_b) ? channel_b : undefined;
    return (
        prefer_true(
            channel_a.stream_id === selected_stream_id,
            channel_b.stream_id === selected_stream_id,
        ) ||
        prefer_true(!channel_a.is_archived, !channel_b.is_archived) ||
        prefer_true(a !== undefined, b !== undefined) ||
        prefer_true(a?.pin_to_top === true, b?.pin_to_top === true) ||
        prefer_true(a?.is_recently_active === true, b?.is_recently_active === true) ||
        prefer_true(a?.is_muted === false, b?.is_muted === false) ||
        (channel_b.stream_weekly_traffic ?? 0) - (channel_a.stream_weekly_traffic ?? 0) ||
        strcmp(channel_a.name, channel_b.name)
    );
}

// Channels whose name matches first, then those whose description
// matches, then the rest.
export function sort_streams<T extends ChannelInfo | Channel>(
    matches: T[],
    query: string,
    selected_stream_id: number | undefined,
): T[] {
    const compare = (a: T, b: T): number => compare_by_activity(a, b, selected_stream_id);
    const name_results = triage(query, matches, (x) => x.name, compare);
    const description_results = triage(query, name_results.rest, (x) => x.description, compare);
    return [...name_results.matches, ...description_results.matches, ...description_results.rest];
}

export function get_topic_matcher(
    query: string,
    realm: Pick<Realm, "realm_empty_topic_display_name">,
): (topic: string) => boolean {
    const cleaned = clean_query_lowercase(query);
    const should_remove_diacritics = !contains_diacritics(cleaned);
    return (topic) =>
        query_matches_string_in_order(
            cleaned,
            get_final_topic_display_name(topic, realm),
            " ",
            should_remove_diacritics,
        );
}
