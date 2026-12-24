// The first word of each name, for the people of one field, which are
// told apart by it. A name stays whole where it is not: where another
// one has the same first word, or where that is only an initial or a
// title, such as "J. Kim" or "Dr. Kim".
export function first_names(names: readonly string[]): string[] {
    const first_words = names.map((name) => /^\s*\S*[\p{L}\p{N}]/u.exec(name)?.[0] ?? name);
    const uses = new Map<string, number>();
    for (const word of first_words) {
        const key = word.toLowerCase();
        uses.set(key, (uses.get(key) ?? 0) + 1);
    }
    return names.map((name, index) => {
        const word = first_words[index]!;
        const is_abbreviated = [...word].length === 1 || name.charAt(word.length) === ".";
        return is_abbreviated || uses.get(word.toLowerCase()) !== 1 ? name : word;
    });
}
