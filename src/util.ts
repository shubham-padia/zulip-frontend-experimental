// Small helpers shared across the client, as in zulip/zulip's
// web/src/util.ts (Apache-2.0).

// Whether two texts are the same but for case.
export function lower_same(a: string, b: string): boolean {
    return a.toLowerCase() === b.toLowerCase();
}

type StreamTopic = {stream_id: number; topic: string};

// Topics are case-insensitive.
export function same_stream_and_topic(a: StreamTopic, b: StreamTopic): boolean {
    return a.stream_id === b.stream_id && lower_same(a.topic, b.topic);
}

// Orders texts as the browser's language does, which puts "apple" next
// to "Apple" rather than after "Zebra". One collator for all, as
// localeCompare is slow in long lists.
const collator = new Intl.Collator();
export function strcmp(a: string, b: string): number {
    return collator.compare(a, b);
}

// Whether two lists hold the same items in the same order.
export function array_compare<T>(a: readonly T[], b: readonly T[]): boolean {
    return a.length === b.length && a.every((item, index) => item === b[index]);
}

// A sorted copy, with each id once.
export function sorted_ids(ids: Iterable<number>): number[] {
    return [...new Set(ids)].toSorted((a, b) => a - b);
}

// The number in an input for a length of time, whole or with one
// decimal; NaN for input that is not a number, such as "24a", which
// parseInt and parseFloat would take for 24.
export function check_time_input(input_value: string, keep_number_as_float = false): number {
    if (Number.isNaN(Number(input_value))) {
        return NaN;
    }
    return keep_number_as_float
        ? Number.parseFloat(Number.parseFloat(input_value).toFixed(1))
        : Number.parseInt(input_value, 10);
}

export function is_numeric_string(text: string): boolean {
    return /^\d+$/.test(text);
}

// The value, or the nearest end of the range it is outside of.
export function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(value, max));
}

// As lodash's _.escape, which Zulip uses to escape text in HTML.
export function escape_html(text: string): string {
    return text
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

// The hash as hexadecimal, or undefined outside a secure context,
// which lacks the Web Crypto API.
export async function sha256_hash(text: string): Promise<string | undefined> {
    if (!window.isSecureContext) {
        return undefined;
    }
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// The parsed JSON, or undefined for text that is not JSON.
export function parse_json(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

export function is_record(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The key of a record's entry for a name that users choose, such as a
// topic's, without regard to case. Every object has a "constructor"
// and a "__proto__" already, so those names get a character that no
// name can have.
export function name_key(name: string): string {
    const key = name.toLowerCase();
    return Object.hasOwn(Object.prototype, key) ? `${key}\0` : key;
}

// Whether the query starts the phrase or one of its words, as
// Zulip's common.phrase_match.
export function phrase_match(query: string, phrase: string): boolean {
    return ` ${phrase.toLowerCase()}`.includes(` ${query.toLowerCase()}`);
}

// Escapes text to match itself in a regular expression.
export function escape_regexp(text: string): string {
    return text.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);
}

export function remove_diacritics(text: string): string {
    // Most names are plain ASCII, and suggestions look at the names of
    // a whole organization on every key.
    if (/^[ -~]*$/.test(text)) {
        return text;
    }
    return text.normalize("NFKD").replaceAll(/\p{M}/gu, "");
}

// As decodeURIComponent, which throws on malformed text such as "%zz"
// or "100%".
export function robust_url_decode(text: string): string {
    try {
        return decodeURIComponent(text);
    } catch {
        // Decode what can be decoded, and keep the rest.
        return text.replaceAll(/(%[\dA-Fa-f]{2})+/g, (encoded) => {
            try {
                return decodeURIComponent(encoded);
            } catch {
                return encoded;
            }
        });
    }
}

// The server counts lengths in Unicode code points, not UTF-16
// code units.
export function code_point_length(text: string): number {
    return [...text].length;
}
