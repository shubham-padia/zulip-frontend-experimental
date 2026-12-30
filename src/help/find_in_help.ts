// Finds rows of the help overlay by what the user types.

import {escape_regexp, remove_diacritics} from "../util.ts";

import type {HelpSection} from "./help_sections.tsx";

// The sections with only the rows where every typed word starts a word
// of the row or of its section's title. Languages written without
// spaces, and other alphabets, match anywhere in a word.
export function find_in_help<Row>(
    sections: readonly HelpSection<Row>[],
    row_text: (row: Row) => string,
    query: string,
): HelpSection<Row>[] {
    // The keys of "Ctrl+K" are words too, but a "+" alone is a key.
    const words = remove_diacritics(query)
        .replaceAll(/(?<=\S)\s*\+/g, " ")
        .split(/\s+/)
        .filter((word) => word !== "")
        .map((word, _index, {length}) => {
            // The C of "Ctrl+C" is a key, not the start of a word.
            const is_key = length > 1 && /^[a-z0-9]$/i.test(word);
            const end = is_key ? "(?![a-z0-9])" : "";
            return new RegExp(`(?<![a-z0-9])${escape_regexp(word)}${end}`, "i");
        });
    return sections
        .map(({title, rows}) => ({
            title,
            rows: rows.filter((row) => {
                const text = remove_diacritics(`${title} ${row_text(row)}`);
                return words.every((word) => word.test(text));
            }),
        }))
        .filter((section) => section.rows.length > 0);
}

export function count_rows(sections: readonly HelpSection<unknown>[]): number {
    return sections.reduce((count, section) => count + section.rows.length, 0);
}
