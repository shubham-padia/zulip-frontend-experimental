// The tabs above the emoji picker's grid, one for each category.

import "../controls/icon_button.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {$t} from "../i18n.ts";
import {EmojiCategoryIcon} from "../icons.tsx";

import type {EmojiPickerSection} from "./emoji_picker_catalog.ts";
import {section_label} from "./emoji_picker_labels.ts";

export function EmojiPickerTabs(props: {
    sections: EmojiPickerSection[];
    // The one in view, but in a search.
    current: number | undefined;
    on_choose: (section: number) => void;
}): JSX.Element {
    return (
        <div
            class="emoji-picker-tabs"
            role="toolbar"
            aria-label={$t({defaultMessage: "Categories"})}
        >
            <For each={props.sections}>
                {(section, index) => (
                    <button
                        type="button"
                        class="icon-button icon-button-bar emoji-picker-tab"
                        tabindex="-1"
                        aria-label={section_label(section.name)}
                        data-tooltip={section_label(section.name)}
                        aria-current={props.current === index() ? "true" : undefined}
                        onClick={() => {
                            props.on_choose(index());
                        }}
                    >
                        <EmojiCategoryIcon category={section.name} class="icon-button-icon" />
                    </button>
                )}
            </For>
        </div>
    );
}
