// The emoji picker, as the web app's emoji_picker.ts: a filter, tabs
// for the categories, a grid of emoji in sections and the name of
// the focused emoji. The arrow keys move through the grid, across
// sections, and up from the first row back to the filter; Page Up
// and Page Down move by section; typing in the grid goes to the
// filter. Escape, or a press outside, closes the picker. The caller
// places the picker and closes it after a pick, if it wants to.

import "./emoji_picker.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, flush, onSettled, untrack} from "solid-js";

import {$t} from "../i18n.ts";
import {EmojiCategoryIcon, SearchIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";

import {get_frequently_used_emojis} from "./emoji_frequency.ts";
import {EmojiGlyph} from "./emoji_glyph.tsx";
import type {EmojiItem, EmojiSuggestion} from "./emoji_matching.ts";
import type {EmojiPickerSectionName, EmojiPosition} from "./emoji_picker_catalog.ts";
import {
    EMOJI_PICKER_COLUMNS,
    get_next_emoji_position,
    get_picker_sections,
    get_visible_section,
} from "./emoji_picker_catalog.ts";
import {use_emoji_data} from "./use_emoji_data.ts";

function section_label(name: EmojiPickerSectionName): string {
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
function display_name(emoji: EmojiSuggestion): string {
    return emoji.emoji_name.replaceAll("_", " ");
}

// One printable character, as the web app's is_printable_ascii lets
// through to the filter.
function is_printable(key: string): boolean {
    return /^[ -~]$/.test(key);
}

export function EmojiPicker(props: {
    on_select: (emoji_name: string) => void;
    on_close: () => void;
}): JSX.Element {
    const {state} = use_app();
    const emoji_data = use_emoji_data(state);
    // As the web app, the frequently used emoji are those of the
    // picker's opening, so that they do not move while it is open.
    const frequently_used: EmojiItem[] = untrack(() => get_frequently_used_emojis(state));
    const [query, set_query] = createSignal("");
    const [position, set_position] = createSignal<EmojiPosition>({section: 0, index: 0});
    const [showcase, set_showcase] = createSignal<EmojiSuggestion | undefined>(undefined);
    const [visible_section, set_visible_section] = createSignal(0);
    let root: HTMLDivElement | undefined;
    let filter: HTMLInputElement | undefined;
    let map: HTMLDivElement | undefined;

    const sections = createMemo(() => {
        const data = emoji_data();
        return data === undefined ? [] : get_picker_sections(data, query(), frequently_used);
    });
    const searching = (): boolean => query().trim() !== "";
    // The tabs are the catalog's, also while searching.
    const catalog = createMemo(() => {
        const data = emoji_data();
        return data === undefined ? [] : get_picker_sections(data, "", frequently_used);
    });

    function emoji_button(target: EmojiPosition): HTMLElement | null {
        return map!.querySelector<HTMLElement>(
            `[data-section="${CSS.escape(String(target.section))}"][data-index="${CSS.escape(String(target.index))}"]`,
        );
    }

    // The focused emoji is the grid's one tab stop. It is set by hand,
    // since thousands of buttons watching the position would all
    // update on each move.
    function make_tabbable(button: HTMLElement): void {
        for (const tabbable of map!.querySelectorAll('.emoji-picker-emoji[tabindex="0"]')) {
            tabbable.setAttribute("tabindex", "-1");
        }
        button.setAttribute("tabindex", "0");
    }

    function focus_emoji(target: EmojiPosition, prevent_scroll = false): void {
        set_position(target);
        emoji_button(target)?.focus({preventScroll: prevent_scroll});
    }

    function focus_filter(): void {
        set_position({section: 0, index: 0});
        set_showcase(undefined);
        map!.scrollTop = 0;
        filter!.focus();
        filter!.setSelectionRange(filter!.value.length, filter!.value.length);
    }

    function scroll_to_section(section: number): void {
        const heading = map!.querySelector<HTMLElement>(
            `[data-heading="${CSS.escape(String(section))}"]`,
        );
        if (heading !== null) {
            map!.scrollTop = heading.offsetTop - map!.offsetTop;
        }
    }

    function on_filter_input(value: string): void {
        set_query(value);
        set_position({section: 0, index: 0});
        set_showcase(undefined);
        map!.scrollTop = 0;
    }

    function on_filter_keydown(event: KeyboardEvent): void {
        const at_end = filter!.selectionStart === filter!.value.length;
        if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            const first = sections()[0]?.emojis[0];
            if (first !== undefined) {
                props.on_select(first.emoji_name);
            }
        } else if (
            ((event.key === "Tab" && !event.shiftKey) ||
                event.key === "ArrowDown" ||
                (event.key === "ArrowRight" && at_end)) &&
            emoji_button({section: 0, index: 0}) !== null
        ) {
            event.preventDefault();
            focus_emoji({section: 0, index: 0});
        }
    }

    function on_grid_keydown(event: KeyboardEvent): void {
        const current = position();
        if (event.key !== ":" && (is_printable(event.key) || event.key === "Backspace")) {
            if (event.ctrlKey || event.metaKey || event.altKey || event.key === " ") {
                return;
            }
            event.preventDefault();
            const value = event.key === "Backspace" ? query().slice(0, -1) : query() + event.key;
            filter!.value = value;
            on_filter_input(value);
            focus_filter();
            return;
        }
        if (
            current.section === 0 &&
            ((event.key === "ArrowUp" && current.index < EMOJI_PICKER_COLUMNS) ||
                (event.key === "ArrowLeft" && current.index === 0))
        ) {
            event.preventDefault();
            focus_filter();
            return;
        }
        const moves: Record<string, number> = {
            ArrowDown: EMOJI_PICKER_COLUMNS,
            ArrowUp: -EMOJI_PICKER_COLUMNS,
            ArrowLeft: -1,
            ArrowRight: 1,
        };
        const move_by = moves[event.key];
        if (move_by !== undefined) {
            event.preventDefault();
            const sizes = sections().map((section) => section.emojis.length);
            const next = get_next_emoji_position(sizes, current, move_by);
            if (next !== undefined) {
                focus_emoji(next);
            }
        } else if (event.key === "PageUp" || event.key === "PageDown") {
            event.preventDefault();
            const section = current.section + (event.key === "PageUp" ? -1 : 1);
            if (section >= 0 && section < sections().length) {
                scroll_to_section(section);
                focus_emoji({section, index: 0}, true);
            }
        }
    }

    onSettled(() => {
        filter!.focus();
        const on_pointerdown = (event: PointerEvent): void => {
            if (event.target instanceof Node && !root!.contains(event.target)) {
                props.on_close();
            }
        };
        document.addEventListener("pointerdown", on_pointerdown, {capture: true});
        return () => {
            document.removeEventListener("pointerdown", on_pointerdown, true);
        };
    });

    return (
        <div
            ref={(element) => {
                root = element;
            }}
            class="emoji-picker"
            role="dialog"
            aria-label={$t({defaultMessage: "Emoji picker"})}
            onKeyDown={(event) => {
                if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    props.on_close();
                }
            }}
        >
            <label class="emoji-picker-filter">
                <SearchIcon class="emoji-picker-filter-icon" />
                <input
                    ref={(element) => {
                        filter = element;
                    }}
                    class="emoji-picker-filter-input"
                    type="text"
                    autocomplete="off"
                    spellcheck={false}
                    placeholder={$t({defaultMessage: "Filter"})}
                    aria-label={$t({defaultMessage: "Filter emoji"})}
                    onInput={(event) => {
                        on_filter_input(event.currentTarget.value);
                    }}
                    onKeyDown={on_filter_keydown}
                />
            </label>
            <div
                class="emoji-picker-tabs"
                role="toolbar"
                aria-label={$t({defaultMessage: "Categories"})}
            >
                <For each={catalog()}>
                    {(section, index) => (
                        <button
                            type="button"
                            class="emoji-picker-tab"
                            tabindex="-1"
                            aria-label={section_label(section.name)}
                            title={section_label(section.name)}
                            aria-current={
                                !searching() && visible_section() === index() ? "true" : undefined
                            }
                            onClick={() => {
                                if (searching()) {
                                    filter!.value = "";
                                    on_filter_input("");
                                    // The catalog must be in the page to
                                    // scroll to its section.
                                    flush();
                                }
                                scroll_to_section(index());
                            }}
                        >
                            <EmojiCategoryIcon
                                category={section.name}
                                class="emoji-picker-tab-icon"
                            />
                        </button>
                    )}
                </For>
            </div>
            <div
                ref={(element) => {
                    map = element;
                }}
                class="emoji-picker-map"
                onScroll={(event) => {
                    const element = event.currentTarget;
                    const offsets = [
                        ...element.querySelectorAll<HTMLElement>("[data-heading]"),
                    ].map((heading) => heading.offsetTop - element.offsetTop);
                    set_visible_section(
                        get_visible_section(offsets, {
                            scroll_top: element.scrollTop,
                            height: element.clientHeight,
                            scroll_height: element.scrollHeight,
                        }),
                    );
                }}
            >
                <For each={sections()}>
                    {(section, section_index) => (
                        <section class="emoji-picker-section">
                            <h3 class="emoji-picker-heading" data-heading={section_index()}>
                                {section_label(section.name)}
                            </h3>
                            <div
                                class="emoji-picker-grid"
                                role="group"
                                aria-label={section_label(section.name)}
                            >
                                <For each={section.emojis}>
                                    {(emoji, index) => (
                                        <button
                                            type="button"
                                            class="emoji-picker-emoji"
                                            data-section={section_index()}
                                            data-index={index()}
                                            tabindex="-1"
                                            aria-label={display_name(emoji)}
                                            onClick={() => {
                                                props.on_select(emoji.emoji_name);
                                            }}
                                            onFocus={(event) => {
                                                make_tabbable(event.currentTarget);
                                                set_position({
                                                    section: section_index(),
                                                    index: index(),
                                                });
                                                set_showcase(emoji);
                                            }}
                                            onMouseMove={(event) => {
                                                if (
                                                    document.activeElement !== event.currentTarget
                                                ) {
                                                    event.currentTarget.focus({
                                                        preventScroll: true,
                                                    });
                                                }
                                            }}
                                            onKeyDown={on_grid_keydown}
                                        >
                                            <EmojiGlyph emoji={emoji.emoji} />
                                        </button>
                                    )}
                                </For>
                            </div>
                        </section>
                    )}
                </For>
            </div>
            <div class="emoji-picker-showcase" aria-hidden="true">
                <Show when={showcase()}>
                    {(emoji) => (
                        <>
                            <EmojiGlyph emoji={emoji().emoji} class="emoji-picker-showcase-glyph" />
                            <span class="emoji-picker-showcase-name">{display_name(emoji())}</span>
                        </>
                    )}
                </Show>
            </div>
        </div>
    );
}
