// Small helpers shared across the client, as in zulip/zulip's
// web/src/util.ts (Apache-2.0).

// Whether two lists hold the same ids in the same order.
export function same_ids(a: readonly number[], b: readonly number[]): boolean {
    return a.length === b.length && a.every((id, index) => id === b[index]);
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
