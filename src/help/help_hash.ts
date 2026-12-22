// The URLs of the informational overlays, as in zulip/zulip's
// web/src/hashchange.ts (Apache-2.0).

// The tabs of the info overlay.
export type InfoTab = "keyboard-shortcuts" | "message-formatting" | "search-filters";

export const about_zulip_hash = "#about-zulip";

const info_tabs_by_hash = new Map<string, InfoTab>([
    ["#keyboard-shortcuts", "keyboard-shortcuts"],
    ["#message-formatting", "message-formatting"],
    ["#search-operators", "search-filters"],
]);

export function parse_info_hash(hash: string): InfoTab | undefined {
    return info_tabs_by_hash.get(hash);
}

export function is_help_hash(hash: string): boolean {
    return hash === about_zulip_hash || info_tabs_by_hash.has(hash);
}
