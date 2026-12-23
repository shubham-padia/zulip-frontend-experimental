// A section of the emoji picker: its heading and its grid of emoji.

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import type {EmojiDict} from "./emoji_data.ts";
import {EmojiGlyph} from "./emoji_glyph.tsx";
import type {EmojiSuggestion} from "./emoji_matching.ts";
import type {EmojiPickerSection} from "./emoji_picker_catalog.ts";
import {EMOJI_PICKER_COLUMNS} from "./emoji_picker_catalog.ts";
import {display_name, section_label} from "./emoji_picker_labels.ts";

// The height of a section that is not filled yet: its buttons, which
// follow the font size, the gaps between them and the grid's padding.
function grid_height(emoji_count: number): string {
    const rows = Math.ceil(emoji_count / EMOJI_PICKER_COLUMNS);
    return `calc(var(--scaled-px) * ${rows * 38} + ${rows * 2 + 2 * 2}px)`;
}

export function EmojiPickerGrid(props: {
    section: EmojiPickerSection;
    section_index: number;
    // Whether the emoji are in the page, rather than only their room.
    is_filled: boolean;
    is_selected: ((emoji: EmojiDict) => boolean) | undefined;
    on_select: (emoji_name: string, keep_open: boolean) => void;
    on_focus: (emoji: EmojiSuggestion, index: number, button: HTMLElement) => void;
    on_key_down: (event: KeyboardEvent) => void;
}): JSX.Element {
    return (
        <section class="emoji-picker-section" data-section-index={props.section_index}>
            <h3 class="emoji-picker-heading" data-heading={props.section_index}>
                {section_label(props.section.name)}
            </h3>
            <div
                class="emoji-picker-grid"
                role="group"
                aria-label={section_label(props.section.name)}
                style={
                    props.is_filled
                        ? undefined
                        : {
                              "min-height": grid_height(props.section.emojis.length),
                          }
                }
            >
                <For each={props.is_filled ? props.section.emojis : []}>
                    {(emoji, index) => (
                        <button
                            type="button"
                            class={[
                                "emoji-picker-emoji",
                                {
                                    "emoji-picker-emoji-selected":
                                        props.is_selected?.(emoji.emoji) === true,
                                },
                            ]}
                            aria-pressed={
                                props.is_selected === undefined
                                    ? undefined
                                    : props.is_selected(emoji.emoji)
                                      ? "true"
                                      : "false"
                            }
                            data-section={props.section_index}
                            data-index={index()}
                            tabindex="-1"
                            aria-label={display_name(emoji)}
                            onClick={(event) => {
                                props.on_select(emoji.emoji_name, event.shiftKey);
                            }}
                            onFocus={(event) => {
                                props.on_focus(emoji, index(), event.currentTarget);
                            }}
                            onMouseMove={(event) => {
                                if (document.activeElement !== event.currentTarget) {
                                    event.currentTarget.focus({
                                        preventScroll: true,
                                    });
                                }
                            }}
                            onKeyDown={(event) => {
                                props.on_key_down(event);
                            }}
                        >
                            <EmojiGlyph emoji={emoji.emoji} />
                        </button>
                    )}
                </For>
            </div>
        </section>
    );
}
