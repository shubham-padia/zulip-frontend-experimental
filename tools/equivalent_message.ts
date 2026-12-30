// Finds the translation of a client message that differs from one of
// Zulip's only in ways its translations can follow: the names of its
// placeholders and tags, spaces, tags the client leaves out, upper
// case, values after a label, and sentences put together.

import {escape_regexp} from "../src/util.ts";

// The names of placeholders, such as {name} and {count, plural, ...},
// but not the text of a plural's branches, such as one {minute}.
const placeholder_regex = /(?<!(?:zero|one|two|few|many|other|=\d+)\s*)\{(\w+)(?=\s*[,}])/g;
const tag_regex = /<(\/?)([\w-]+)>/g;

function names_in(message: string, regex: RegExp, group: number): string[] {
    return [...new Set([...message.matchAll(regex)].map((match) => match[group] ?? ""))];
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

function is_caseless(message: string): boolean {
    const text = without_tags(message).replaceAll(placeholder_regex, "");
    return text.toLowerCase() === text.toUpperCase();
}

export type Catalog = Record<string, string>;
export type Adapter = (translation: string) => string | undefined;

// Turns a translation of the Zulip message into one of the client's,
// or undefined if the two differ in more than form.
export function translation_adapter(
    client_message: string,
    zulip_message: string,
): Adapter | undefined {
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
    if (adapted === upper_case_text(client_message)) {
        // Lower case can't be made from upper case, such as for
        // German nouns. Many scripts have no cases.
        return (translation) => (is_caseless(translation) ? adapt(translation) : undefined);
    }
    if (upper_case_first(adapted) === client_message) {
        return (translation) => upper_case_first(adapt(translation));
    }
    return undefined;
}

// Upper case, except in the names of placeholders and tags.
function upper_case_text(message: string): string {
    return message.replaceAll(/\{\w+\}|<\/?[\w-]+>|[^{<]+/g, (part) =>
        /^[{<]/.test(part) ? part : part.toUpperCase(),
    );
}

function upper_case_first(message: string): string {
    return message.slice(0, 1).toUpperCase() + message.slice(1);
}

// A key that equivalent messages share, to look for them by.
export function equivalence_key(message: string): string {
    return without_tags(message)
        .replaceAll(placeholder_regex, "{")
        .replaceAll(/\s+/g, " ")
        .trim()
        .toUpperCase();
}

const empty_tag_regex = /<([\w-]+)><\/\1>/g;

// What the client may write in place of an empty tag: placeholders,
// such as #{channel_name} or <b>{name}</b>, but no words.
function is_wordless(text: string): boolean {
    const rest = without_tags(text).replaceAll(/\{\w+\}/g, "");
    return text !== rest && !/\p{L}/u.test(rest);
}

function without_other_tags(message: string): string {
    return message.replaceAll(/<([\w-]+)>\s*<\/\1>|<\/?[\w-]+>/g, (_, empty?: string) =>
        empty === undefined ? "" : `<${empty}></${empty}>`,
    );
}

function has_other_tag(message: string): boolean {
    return without_other_tags(message) !== message;
}

// As translation_adapter, for a Zulip message whose code fills in an
// empty tag, such as <z-user></z-user>, where the client has a
// placeholder.
export function filled_tag_adapter(
    client_message: string,
    zulip_message: string,
): Adapter | undefined {
    // Zulip shows something at the end of the sentence, such as people,
    // which the client shows after it.
    const last_tag = / (<([\w-]+)><\/\2>)$/.exec(zulip_message)?.[0];
    if (last_tag !== undefined && zulip_message === client_message + last_tag) {
        return (translation) =>
            translation.endsWith(last_tag) ? translation.slice(0, -last_tag.length) : undefined;
    }
    if (!/<[\w-]+>/.test(client_message) && has_other_tag(zulip_message)) {
        const adapt = filled_tag_adapter(client_message, without_other_tags(zulip_message));
        return adapt && ((translation) => adapt(without_other_tags(translation)));
    }
    const tags = [
        ...new Set([...zulip_message.matchAll(empty_tag_regex)].map((match) => match[0])),
    ];
    if (tags.length === 0) {
        return undefined;
    }
    let pattern = escape_regexp(zulip_message);
    for (const [index, tag] of tags.entries()) {
        const [first = "", ...rest] = pattern.split(escape_regexp(tag));
        pattern = `${first}(?<tag${index}>.+?)${rest.join(`\\k<tag${index}>`)}`;
    }
    const groups = new RegExp(`^${pattern}$`).exec(client_message)?.groups;
    if (groups === undefined) {
        return undefined;
    }
    const fillings = tags.map((_, index) => groups[`tag${index}`] ?? "");
    if (fillings.some((filling) => !is_wordless(filling))) {
        return undefined;
    }
    return (translation) => {
        let filled = translation;
        for (const [index, tag] of tags.entries()) {
            // Some translations have a space in the tag.
            const parts = filled.replaceAll(/<([\w-]+)>\s+<\/\1>/g, "<$1></$1>").split(tag);
            if (parts.length === 1) {
                return undefined;
            }
            filled = parts.join(fillings[index]);
        }
        return filled;
    };
}

// Translates a client message with a language's catalog.
type Translator = (catalog: Catalog) => string | undefined;

// What the client adds to a label: a colon or an ellipsis, then a
// value, a count or a keyboard shortcut in parentheses.
const label_suffix_regexes = [
    /(?:…|:|:? \((?:\{\w+\}|[a-z:])\)|: \{\w+\}| #\{\w+\})\.?$/,
    // Where Zulip's label has the colon.
    /(?<=:) \{\w+\}\.?$/,
];

// Finds the translations of the client's messages in catalogs that
// have the given Zulip messages.
export function create_translator_finder(
    zulip_messages: Iterable<string>,
): (message: string) => Translator[] {
    const all_messages = new Set(zulip_messages);
    const by_key = Map.groupBy(all_messages, equivalence_key);
    const with_empty_tags = [...all_messages].filter((message) => has_empty_tag(message));

    function whole_message(message: string): Translator[] {
        const adapters: {zulip_message: string; adapt: Adapter | undefined}[] = [
            ...(by_key.get(equivalence_key(message)) ?? []).map((zulip_message) => ({
                zulip_message,
                adapt: translation_adapter(message, zulip_message),
            })),
            ...with_empty_tags.map((zulip_message) => ({
                zulip_message,
                adapt: filled_tag_adapter(message, zulip_message),
            })),
        ];
        const exact: Translator[] = all_messages.has(message)
            ? [(catalog) => catalog[message]]
            : [];
        return [
            ...exact,
            ...adapters
                .filter(({adapt}) => adapt !== undefined)
                .map(({zulip_message, adapt}): Translator => (catalog) => {
                    const translation = catalog[zulip_message] ?? "";
                    return translation === "" ? undefined : adapt?.(translation);
                }),
        ];
    }

    // A label with a value after it, or in parentheses.
    function label(message: string): Translator[] {
        const [, inner] = /^\(([^()]+)\)$/.exec(message) ?? [];
        if (inner !== undefined) {
            return whole_message(inner).map((translate) => (catalog) => {
                const translation = translate(catalog) ?? "";
                return translation === "" ? undefined : `(${translation})`;
            });
        }
        return label_suffix_regexes.flatMap((regex) => {
            const suffix = regex.exec(message);
            if (suffix === null) {
                return [];
            }
            const text = message.slice(0, suffix.index);
            const add_suffix = (translation: string): string | undefined =>
                translation === "" ? undefined : translation + suffix[0];
            return [
                ...whole_message(text).map(
                    (translate) => (catalog: Catalog) => add_suffix(translate(catalog) ?? ""),
                ),
                // Where Zulip's label is a sentence of its own.
                ...whole_message(`${text}.`).map(
                    (translate) => (catalog: Catalog) =>
                        add_suffix((translate(catalog) ?? "").replace(/[.。।]$/, "")),
                ),
            ];
        });
    }

    // Sentences that Zulip translates one by one.
    function sentences(message: string): Translator[] {
        const [head, ...rest] = message.split(/(?<=[.?]) (?=[\p{Lu}{])|(?<=:) (?=\{\w+, )/u);
        if (head === undefined || rest.length === 0) {
            return [];
        }
        const translators = [head, ...rest].map((part) => [...whole_message(part), ...label(part)]);
        if (translators.some((found) => found.length === 0)) {
            return [];
        }
        return [
            (catalog) => {
                const translations = translators.map((found) => first_translation(found, catalog));
                return translations.every((translation) => translation !== undefined)
                    ? translations.join(" ")
                    : undefined;
            },
        ];
    }

    return (message) => [...whole_message(message), ...label(message), ...sentences(message)];
}

export function first_translation(translators: Translator[], catalog: Catalog): string | undefined {
    for (const translate of translators) {
        const translation = translate(catalog);
        // An empty string is a message no one has translated yet.
        if (translation !== undefined && translation !== "") {
            return translation;
        }
    }
    return undefined;
}
