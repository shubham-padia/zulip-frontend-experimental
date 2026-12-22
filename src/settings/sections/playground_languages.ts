// The languages that the code playground form suggests, as zulip/zulip's
// web/src/realm_playground.ts and settings_playgrounds.ts (Apache-2.0).

import {$t, intl} from "../../i18n.ts";
import pygments_data from "../../typeahead/pygments_data.json";
import {clean_query_lowercase, triage_raw} from "../../typeahead/typeahead.ts";
import {compare_language, get_language_names} from "../../typeahead/typeahead_helper.ts";
import {remove_diacritics} from "../../util.ts";

// As many as the web app's typeaheads show.
const MAX_SUGGESTIONS = 50;

const languages: Record<string, {pretty_name: string} | undefined> = pygments_data.langs;

export type LanguageSuggestion = {value: string; label: string};

// Pygments' languages by their pretty names, the most used first,
// each with its aliases.
const aliases_of = new Map<string, string[]>();
for (const alias of get_language_names().toSorted(compare_language)) {
    const pretty_name = languages[alias]?.pretty_name ?? alias;
    aliases_of.set(pretty_name, [...(aliases_of.get(pretty_name) ?? []), alias]);
}

function custom_language_label(query: string): string {
    return $t({defaultMessage: "Custom language: {query}"}, {query});
}

// The languages that a query matches by name or alias, best first. The
// query itself is a language too, for a playground whose language
// Pygments does not know, as are those of the other playgrounds.
export function playground_language_suggestions(
    query: string,
    playground_languages: readonly string[],
): LanguageSuggestion[] {
    const labels = new Map<string, string>();
    const custom = clean_query_lowercase(query);
    for (const language of [custom, ...playground_languages]) {
        if (language !== "") {
            labels.set(language, custom_language_label(language));
        }
    }
    for (const [name, aliases] of aliases_of) {
        labels.set(
            name,
            `${name} (${intl.formatList(aliases, {type: "conjunction", style: "narrow"})})`,
        );
    }

    const names_of = (language: string): string[] => [
        language,
        ...(aliases_of.get(language) ?? []),
    ];
    const trimmed = query.trim().toLowerCase();
    let matches = labels.keys().toArray();
    if (trimmed !== "") {
        const stripped = remove_diacritics(trimmed);
        const triaged = triage_raw(
            trimmed,
            matches.filter((language) =>
                names_of(language).some((name) =>
                    remove_diacritics(name.toLowerCase()).startsWith(stripped),
                ),
            ),
            names_of,
        );
        matches = [
            ...triaged.exact_matches,
            ...triaged.begins_with_case_insensitive_diacritic_matches,
            ...triaged.begins_with_case_sensitive_matches,
            ...triaged.begins_with_case_insensitive_matches,
        ];
        // The query as typed comes after the languages whose alias it is.
        if (matches.includes(trimmed)) {
            matches = [...matches.filter((language) => language !== trimmed), trimmed];
        }
    }
    return matches
        .slice(0, MAX_SUGGESTIONS)
        .map((language) => ({value: language, label: labels.get(language) ?? language}));
}
