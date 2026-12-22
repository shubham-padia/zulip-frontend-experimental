// Finds the translation of a client message that differs from one of
// Zulip's only in ways its translations can follow: the names of its
// placeholders and tags, spaces, tags the client leaves out, and
// upper case.

// The names of placeholders, such as {name} and {count, plural, ...},
// but not the text of a plural's branches, such as one {minute}.
const placeholder_regex = /(?<!(?:zero|one|two|few|many|other|=\d+)\s*)\{(\w+)(?=\s*[,}])/g;
const tag_regex = /<(\/?)([\w-]+)>/g;

function names_in(message: string, regex: RegExp, group: number): string[] {
    return new Set(message.matchAll(regex).map((match) => match[group] ?? "")).values().toArray();
}

function rename(message: string, names: Map<string, string>, tags: Map<string, string>): string {
    return message
        .replaceAll(placeholder_regex, (_, name: string) => `{${names.get(name) ?? name}`)
        .replaceAll(
            tag_regex,
            (_, slash: string, tag: string) => `<${slash}${tags.get(tag) ?? tag}>`,
        )
        .replaceAll(/\s+/g, " ")
        .trim();
}

function pair_up(from: string[], to: string[]): Map<string, string> {
    return new Map(from.map((name, index) => [name, to[index] ?? name]));
}

function without_tags(message: string): string {
    return message.replaceAll(/<\/?[\w-]+>/g, "");
}

function has_empty_tag(message: string): boolean {
    return /<([\w-]+)><\/\1>/.test(message);
}

function is_caseless(text: string): boolean {
    return text.toLowerCase() === text.toUpperCase();
}

// Turns a translation of the Zulip message into one of the client's,
// or undefined if the two differ in more than form.
export function translation_adapter(
    client_message: string,
    zulip_message: string,
): ((translation: string) => string | undefined) | undefined {
    // A tag with nothing in it is filled in by the code.
    const strips_tags =
        !/<[\w-]+>/.test(client_message) &&
        /<[\w-]+>/.test(zulip_message) &&
        !has_empty_tag(zulip_message);
    const prepare = strips_tags ? without_tags : (message: string): string => message;
    const names = pair_up(
        names_in(prepare(zulip_message), placeholder_regex, 1),
        names_in(client_message, placeholder_regex, 1),
    );
    const tags = pair_up(
        names_in(prepare(zulip_message), tag_regex, 2),
        names_in(client_message, tag_regex, 2),
    );
    const adapt = (message: string): string => rename(prepare(message), names, tags);
    const adapted = adapt(zulip_message);
    if (adapted === client_message) {
        return adapt;
    }
    if (adapted === client_message.toUpperCase()) {
        // Lower case can't be made from upper case, such as for
        // German nouns. Many scripts have no cases.
        return (translation) => (is_caseless(translation) ? adapt(translation) : undefined);
    }
    return undefined;
}

// A key that equivalent messages share, to look for them by.
export function equivalence_key(message: string): string {
    return without_tags(message)
        .replaceAll(placeholder_regex, "{")
        .replaceAll(/\s+/g, " ")
        .trim()
        .toUpperCase();
}
