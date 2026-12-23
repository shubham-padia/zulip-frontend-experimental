// The emoji picker, as the web app's emoji_picker.ts: a filter, tabs
// for the categories, a grid of emoji in sections and the name of
// the focused emoji. The arrow keys move through the grid, across
// sections, and up from the first row back to the filter; Page Up
// and Page Down move by section; typing in the grid goes to the
// filter. Escape, or a press outside, closes the picker. The caller
// places the picker and closes it after a pick, if it wants to.
//
// As in the web app, the picker opens with its first two sections,
// and fills each other section as it scrolls near, or as the keyboard
// moves into it: thousands of emoji at once would make it slow to
// open.

import "./emoji_picker.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Show,
    createEffect,
    createMemo,
    createSignal,
    flush,
    onCleanup,
    onSettled,
    untrack,
} from "solid-js";

import {$t} from "../i18n.ts";
import {EmojiCategoryIcon, SearchIcon} from "../icons.tsx";
import {is_touch_screen} from "../layout/media_query.ts";
import {reading_order_key} from "../layout/page_direction.ts";
import {use_app} from "../state/app_context.ts";

import type {EmojiDict} from "./emoji_data.ts";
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

// The sections that a picker fills when it opens.
const INITIAL_SECTIONS = 2;
// The height of a section that is not filled yet: its buttons, which
// follow the font size, the gaps between them and the grid's padding.
function grid_height(emoji_count: number): string {
    const rows = Math.ceil(emoji_count / EMOJI_PICKER_COLUMNS);
    return `calc(var(--scaled-px) * ${rows * 38} + ${rows * 2 + 2 * 2}px)`;
}

// One printable character, as the web app's is_printable_ascii lets
// through to the filter.
function is_printable(key: string): boolean {
    return /^[ -~]$/.test(key);
}

export function EmojiPicker(props: {
    // keep_open is whether the user held Shift, which in the web
    // app's reaction picker picks without closing it.
    on_select: (emoji_name: string, keep_open: boolean) => void;
    on_close: () => void;
    // Marks emoji, such as those the user already reacted with.
    is_selected?: (emoji: EmojiDict) => boolean;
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
    // The one that Enter in the filter picks.
    const first_emoji = (): EmojiSuggestion | undefined => sections()[0]?.emojis[0];
    const searching = (): boolean => query().trim() !== "";
    // The tabs are the catalog's, also while searching.
    const catalog = createMemo(() => {
        const data = emoji_data();
        return data === undefined ? [] : get_picker_sections(data, "", frequently_used);
    });
    // Without an IntersectionObserver, which only the unit tests lack,
    // every section is filled.
    const lazy = typeof IntersectionObserver !== "undefined";
    const [filled, set_filled] = createSignal<ReadonlySet<number>>(() => {
        // Other sections start with the first ones filled again.
        sections();
        return new Set(Array.from({length: INITIAL_SECTIONS}).keys());
    });
    let observer: IntersectionObserver | undefined;
    function observe_sections(): void {
        if (observer === undefined) {
            return;
        }
        observer.disconnect();
        for (const element of map!.querySelectorAll("[data-section-index]")) {
            observer.observe(element);
        }
    }
    createEffect(sections, () => {
        observe_sections();
    });
    const is_filled = (section: number): boolean => !lazy || filled().has(section);
    function fill(section: number): void {
        if (!is_filled(section)) {
            set_filled(new Set([...filled(), section]));
            flush();
        }
    }
    onCleanup(() => {
        observer?.disconnect();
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
        fill(target.section);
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
        fill(section);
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
        const key = reading_order_key(event.key);
        const at_end = filter!.selectionStart === filter!.value.length;
        if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            const first = first_emoji();
            if (first !== undefined) {
                props.on_select(first.emoji_name, event.shiftKey);
            }
        } else if (
            ((event.key === "Tab" && !event.shiftKey) ||
                event.key === "ArrowDown" ||
                (key === "ArrowRight" && at_end)) &&
            emoji_button({section: 0, index: 0}) !== null
        ) {
            event.preventDefault();
            focus_emoji({section: 0, index: 0});
        }
    }

    function on_grid_keydown(event: KeyboardEvent): void {
        const current = position();
        const key = reading_order_key(event.key);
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
                (key === "ArrowLeft" && current.index === 0))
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
        const move_by = moves[key];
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
        // As in the web app, a touch screen's keyboard does not open
        // over the picker until the user asks for the filter.
        if (!is_touch_screen()) {
            filter!.focus();
        }
        if (lazy) {
            observer = new IntersectionObserver(
                (entries) => {
                    for (const entry of entries) {
                        const section = Number(entry.target.getAttribute("data-section-index"));
                        if (entry.isIntersecting) {
                            fill(section);
                        }
                    }
                },
                {root: map!, rootMargin: `${map!.clientHeight / 2}px 0px`},
            );
            observe_sections();
        }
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
                // As in the web app, the key that opens a message's
                // picker closes it, but in a search, which it is part of.
                const closes = event.key === ":" && (!searching() || sections().length === 0);
                if (event.key === "Escape" || closes) {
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
                    spellcheck="false"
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
                            data-tooltip={section_label(section.name)}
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
                        <section class="emoji-picker-section" data-section-index={section_index()}>
                            <h3 class="emoji-picker-heading" data-heading={section_index()}>
                                {section_label(section.name)}
                            </h3>
                            <div
                                class="emoji-picker-grid"
                                role="group"
                                aria-label={section_label(section.name)}
                                style={
                                    is_filled(section_index())
                                        ? undefined
                                        : {
                                              "min-height": grid_height(section.emojis.length),
                                          }
                                }
                            >
                                <For each={is_filled(section_index()) ? section.emojis : []}>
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
                                            data-section={section_index()}
                                            data-index={index()}
                                            tabindex="-1"
                                            aria-label={display_name(emoji)}
                                            onClick={(event) => {
                                                props.on_select(emoji.emoji_name, event.shiftKey);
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
                <Show when={showcase() ?? first_emoji()}>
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
