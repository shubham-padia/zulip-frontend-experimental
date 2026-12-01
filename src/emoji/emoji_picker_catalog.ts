// The emoji picker's sections and keyboard movement, as zulip/zulip's
// emoji_picker.ts (Apache-2.0): "Frequently used" first, then the
// Unicode categories, then Custom; while searching, one section of
// results.

import type {EmojiCategoryName, EmojiData, EmojiDict} from "./emoji_data.ts";
import type {EmojiItem, EmojiSuggestion} from "./emoji_matching.ts";
import {search_emojis} from "./emoji_matching.ts";

// The picker's grid has this many emoji in a row.
export const EMOJI_PICKER_COLUMNS = 6;

export type EmojiPickerSectionName = EmojiCategoryName | "Frequently used" | "Search results";

export type EmojiPickerSection = {
    name: EmojiPickerSectionName;
    // Each emoji under the name the picker shows and picks.
    emojis: EmojiSuggestion[];
};

function reaction_key(emoji: EmojiDict): string {
    return emoji.is_realm_emoji
        ? `${emoji.reaction_type},${emoji.emoji_code}`
        : `unicode_emoji,${emoji.emoji_code}`;
}

export function get_picker_catalog(
    data: EmojiData,
    frequently_used: readonly EmojiItem[],
): EmojiPickerSection[] {
    const by_key = new Map<string, EmojiDict>();
    for (const emoji of data.emojis_by_name.values()) {
        by_key.set(reaction_key(emoji), emoji);
    }
    const frequent: EmojiSuggestion[] = [];
    for (const {emoji_type, emoji_code} of frequently_used) {
        const emoji = by_key.get(`${emoji_type},${emoji_code}`);
        if (emoji !== undefined) {
            frequent.push({emoji_name: emoji.name, emoji});
        }
    }
    const categories = data.categories.map(({name, emojis}): EmojiPickerSection => ({
        name,
        emojis: emojis.map((emoji) => ({emoji_name: emoji.name, emoji})),
    }));
    return frequent.length > 0
        ? [{name: "Frequently used", emojis: frequent}, ...categories]
        : categories;
}

// The catalog, or one section of results while the query is not
// blank.
export function get_picker_sections(
    data: EmojiData,
    query: string,
    frequently_used: readonly EmojiItem[],
): EmojiPickerSection[] {
    if (query.trim() === "") {
        return get_picker_catalog(data, frequently_used);
    }
    return [{name: "Search results", emojis: search_emojis(data, query, frequently_used)}];
}

export type EmojiPosition = {section: number; index: number};

// Where an arrow key moves the focus from position, by move_by emoji
// (1 or 6, either way), as the web app's get_next_emoji_coordinates:
// past a section's end into the next section, keeping the column
// when moving by rows. Undefined where there is no emoji to move to.
export function get_next_emoji_position(
    section_sizes: readonly number[],
    position: EmojiPosition,
    move_by: number,
): EmojiPosition | undefined {
    const columns = EMOJI_PICKER_COLUMNS;
    let section = position.section;
    let index = position.index + move_by;
    if (index < 0) {
        section -= 1;
        const size = section_sizes[section];
        if (size === undefined) {
            return undefined;
        }
        index = size - 1;
        if (move_by === -columns) {
            const last_row_start = size - (size % columns);
            index = last_row_start + position.index;
            if (index >= size) {
                index -= columns;
            }
        }
    } else if (index >= section_sizes[section]!) {
        section += 1;
        const size = section_sizes[section];
        if (size === undefined) {
            return undefined;
        }
        // The web app keeps the column against the first section's
        // size here, a slip; this keeps it against the section that
        // the focus moves to.
        index = move_by === columns ? Math.min(position.index % columns, size - 1) : 0;
    }
    return {section, index};
}

// The section whose heading is at or above the middle of the
// scrolled view, as the web app's emoji_select_tab: the first at the
// top, and the last at the bottom.
export function get_visible_section(
    heading_offsets: readonly number[],
    view: {scroll_top: number; height: number; scroll_height: number},
): number {
    if (view.scroll_top === 0) {
        return 0;
    }
    if (view.scroll_top + view.height >= view.scroll_height) {
        return heading_offsets.length - 1;
    }
    let visible = 0;
    for (const [section, offset] of heading_offsets.entries()) {
        if (view.scroll_top + view.height / 2 >= offset) {
            visible = section;
        }
    }
    return visible;
}
