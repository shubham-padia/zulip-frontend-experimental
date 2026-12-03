// Linkifier patterns, written in re2's syntax for the server, as
// JavaScript regular expressions.

// A linkifier's pattern as a JavaScript regular expression, which
// matches wherever re2 would. Undefined if it has syntax that
// JavaScript lacks.
export function linkifier_regex(pattern: string): RegExp | undefined {
    const source = pattern.replaceAll("(?P<", "(?<");
    try {
        // Unicode mode understands re2's \pL and \x{NNNN}.
        return new RegExp(
            source
                .replaceAll(/\\x\{([\da-fA-F]+)\}/g, String.raw`\u{$1}`)
                .replaceAll(/\\([pP])([A-Za-z])/g, "\\$1{$2}"),
            "u",
        );
    } catch {
        // Unicode mode rejects some syntax that re2 accepts, such as
        // the escape \_.
    }
    // Without Unicode mode, \pL and \x{NNNN} would match other text.
    if (/\\[pPx]/.test(source)) {
        return undefined;
    }
    try {
        return new RegExp(source);
    } catch {
        return undefined;
    }
}
