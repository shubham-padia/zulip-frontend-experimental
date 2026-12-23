const graphemes = new Intl.Segmenter(undefined, {granularity: "grapheme"});

function first_letter(word: string): string {
    const [first] = graphemes.segment(word);
    return first?.segment.toLocaleUpperCase() ?? "";
}

// The first letters of a name's first and last words, such as "AK" for
// "Alex Kim (they)".
export function name_initials(name: string): string[] {
    const words = name
        .replaceAll(/\([^)]*\)/g, " ")
        .split(/\s+/)
        .map((word) => word.replace(/^[^\p{L}\p{N}]+/u, ""))
        .filter((word) => word !== "");
    const shown = words.length > 1 ? [words[0]!, words.at(-1)!] : words;
    return shown.map((word) => first_letter(word));
}

const COLOR_COUNT = 8;

// Sets --color-user-initials, the color that the initials are on.
export function initials_color_class(user_id: number): string {
    return `user-initials-color-${user_id % COLOR_COUNT}`;
}
