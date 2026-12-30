// The text, split into what the query matches, the starts of words,
// and the rest.
export function split_matches(text: string, query: string): {text: string; matches: boolean}[] {
    const query_words = query
        .toLowerCase()
        .split(/\s+/)
        .filter((word) => word !== "");
    const parts: {text: string; matches: boolean}[] = [];
    // Separators, such as spaces, are parts of their own.
    for (const word of text.split(/([\s"#()/[\]_-]+)/)) {
        const match = Math.max(
            0,
            ...query_words
                .filter((query_word) => word.toLowerCase().startsWith(query_word))
                .map((query_word) => query_word.length),
        );
        if (match > 0) {
            parts.push({text: word.slice(0, match), matches: true});
        }
        if (match < word.length) {
            parts.push({text: word.slice(match), matches: false});
        }
    }
    return parts;
}
