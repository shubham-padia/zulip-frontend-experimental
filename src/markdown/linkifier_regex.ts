// Linkifier patterns, written in re2's syntax for the server, as
// JavaScript regular expressions.

// Punctuation that re2 lets a pattern escape, and JavaScript's Unicode
// mode does not.
const needlessly_escaped_re = /[ !"#%&',\-:;<=>@_`~]/;

function code_point_escape(hex: string): string {
    return String.raw`\u{${hex}}`;
}

// Unicode mode understands re2's \pL and \x{NNNN}, in its own syntax.
function to_unicode_mode(source: string): string {
    return source.replaceAll(
        /\\(?:x\{([\da-fA-F]+)\}|([pP])([A-Za-z])|([\s\S]))/g,
        (
            escape: string,
            hex: string | undefined,
            property: string | undefined,
            category: string | undefined,
            char: string | undefined,
        ) => {
            if (hex !== undefined) {
                return code_point_escape(hex);
            }
            if (property !== undefined && category !== undefined) {
                return `\\${property}{${category}}`;
            }
            if (char !== undefined && needlessly_escaped_re.test(char)) {
                return code_point_escape((char.codePointAt(0) ?? 0).toString(16));
            }
            return escape;
        },
    );
}

// A linkifier's pattern as a JavaScript regular expression, which
// matches wherever re2 would. Undefined if it has syntax that
// JavaScript lacks.
export function linkifier_regex(pattern: string, flags = ""): RegExp | undefined {
    const source = pattern.replaceAll("(?P<", "(?<");
    try {
        return new RegExp(to_unicode_mode(source), `u${flags}`);
    } catch {
        // Unicode mode rejects some syntax that re2 accepts, such as
        // a "}" on its own.
    }
    // Without Unicode mode, \pL and \x{NNNN} would match other text.
    if (/\\[pPx]/.test(source)) {
        return undefined;
    }
    try {
        return new RegExp(source, flags);
    } catch {
        return undefined;
    }
}

// The pattern with the boundaries that the server adds around it: its
// first group is what comes before the text to link, its second the
// text, and its last what comes after. As compile_linkifier in Zulip's
// linkifiers.ts, which must match prepare_linkifier_pattern in
// zerver/lib/markdown/__init__.py.
export function bounded_linkifier_regex(pattern: string): RegExp | undefined {
    // The flags that re2 lets a pattern start with, such as (?i) to
    // ignore case, change nothing about the boundaries.
    const flags = /^\(\?([ims]+)\)/.exec(pattern);
    return linkifier_regex(
        String.raw`(^|\s|\x{0085}|\pZ|['"(,:<])(` +
            pattern.slice(flags?.[0].length ?? 0) +
            String.raw`)($|[^\pL\pN])`,
        [...new Set(flags?.[1])].join(""),
    );
}
