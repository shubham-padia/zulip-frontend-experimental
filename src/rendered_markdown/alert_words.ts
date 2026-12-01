// Highlights the user's alert words in message HTML. Adapted from
// zulip/zulip's web/src/alert_words.ts (Apache-2.0).

// The words to highlight, longest first. The greedy highlighting
// below cannot handle overlapping alert words, but this order
// reduces some symptoms of that, as in Zulip (zulip/zulip#28415).
export function alert_words_to_highlight(words: readonly string[]): string[] {
    return [...words].sort((a, b) => b.length - a.length);
}

const alert_regex_replacements = new Map<string, string>([
    ["&", "&amp;"],
    ["<", "&lt;"],
    [">", "&gt;"],
    // Accept quotes with or without HTML escaping
    ['"', '(?:"|&quot;)'],
    ["'", "(?:'|&#39;)"],
]);

function escape_regexp(text: string): string {
    return text.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);
}

// Wraps each alert word in `content`, which is HTML, in a
// `<span class='alert-word'>`. Matching ignores case, and a word must
// start and end at a space, a tag or punctuation. Text inside a tag,
// such as an attribute, is not changed.
export function highlight_alert_words(content: string, words: readonly string[]): string {
    let updated_content = content;

    for (const word of words) {
        const clean = escape_regexp(word).replaceAll(
            /["&'<>]/g,
            (c) => alert_regex_replacements.get(c) ?? c,
        );
        const before_punctuation = String.raw`\s|^|>|[\(\".,';\[]`;
        const after_punctuation = String.raw`(?=\s)|$|<|[\)\"\?!:.,';\]!]`;

        const regex = new RegExp(`(${before_punctuation})(${clean})(${after_punctuation})`, "ig");
        updated_content = updated_content.replace(
            regex,
            (
                match: string,
                before: string,
                word: string,
                after: string,
                offset: number,
                content: string,
            ) => {
                // Logic for ensuring that we don't muck up rendered HTML.
                const pre_match = content.slice(0, offset);
                // We want to find the position of the `<` and `>` only in the
                // match and the string before it. So, don't include the last
                // character of match in `check_string`. This covers the corner
                // case when there is an alert word just before `<` or `>`.
                const check_string = pre_match + match.slice(0, -1);
                const in_tag = check_string.lastIndexOf("<") > check_string.lastIndexOf(">");
                // Matched word is inside an HTML tag so don't perform any highlighting.
                if (in_tag) {
                    return before + word + after;
                }
                return before + "<span class='alert-word'>" + word + "</span>" + after;
            },
        );
    }

    return updated_content;
}
