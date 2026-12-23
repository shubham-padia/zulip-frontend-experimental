// The names that the emoji picker shows.

import {$t} from "../i18n.ts";

import type {EmojiSuggestion} from "./emoji_matching.ts";
import type {EmojiPickerSectionName} from "./emoji_picker_catalog.ts";

export function section_label(name: EmojiPickerSectionName): string {
    const labels: Record<EmojiPickerSectionName, string> = {
        "Frequently used": $t({defaultMessage: "Frequently used"}),
        "Smileys & Emotion": $t({defaultMessage: "Smileys & Emotion"}),
        "People & Body": $t({defaultMessage: "People & Body"}),
        "Animals & Nature": $t({defaultMessage: "Animals & Nature"}),
        "Food & Drink": $t({defaultMessage: "Food & Drink"}),
        Activities: $t({defaultMessage: "Activities"}),
        "Travel & Places": $t({defaultMessage: "Travel & Places"}),
        Objects: $t({defaultMessage: "Objects"}),
        Symbols: $t({defaultMessage: "Symbols"}),
        Flags: $t({defaultMessage: "Flags"}),
        Custom: $t({defaultMessage: "Custom"}),
        "Search results": $t({defaultMessage: "Search results"}),
    };
    return labels[name];
}

// The name an emoji shows under, as the web app's: with spaces.
export function display_name(emoji: EmojiSuggestion): string {
    return emoji.emoji_name.replaceAll("_", " ");
}
