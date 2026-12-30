// The list of suggestions under (or over) a text field, with the
// keyboard and mouse behavior of zulip/zulip's web/src/
// bootstrap_typeahead.ts (Apache-2.0): the first item is highlighted;
// the arrow keys move the highlight, wrapping around; Enter and Tab
// pick it; Escape closes the list. The mouse highlights an item only
// once it moves, so a pointer resting where the list opens does not
// take over from the keyboard.
//
// The field is an ARIA combobox and the list its listbox: the field
// keeps the focus, and aria-activedescendant names the highlighted
// option.

import "../controls/current_option.css";
import "./typeahead_list.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, createSignal} from "solid-js";

import {is_escape_press} from "../popovers/menu_keys.ts";

import {MatchedQuery} from "./matched_text.tsx";

export type TypeaheadNavigation = {
    // The highlighted item.
    active_index: () => number;
    set_active_index: (index: number) => void;
    // Handles a key in the field. "select" asks to pick the
    // highlighted item, and "close" to close the list; "moved" means
    // the key moved the highlight. undefined leaves the key alone.
    handle_key: (event: KeyboardEvent) => "select" | "close" | "moved" | undefined;
    // Whether the pointer moved since the list last changed.
    mouse_moved: () => boolean;
    set_mouse_moved: (moved: boolean) => void;
};

// Navigation over a list that is shown while it has items. The
// highlight returns to the first item when the items change, or to none
// where start_index gives -1.
export function create_typeahead_navigation(
    items: () => readonly unknown[],
    start_index: () => number = () => 0,
): TypeaheadNavigation {
    const current_items = createMemo(items);
    const [active_index, set_active_index] = createSignal(() => {
        current_items();
        return start_index();
    });
    const [mouse_moved, set_mouse_moved] = createSignal(() => {
        current_items();
        return false;
    });
    return {
        active_index,
        set_active_index,
        mouse_moved,
        set_mouse_moved,
        handle_key(event) {
            set_mouse_moved(false);
            const n = items().length;
            if (n === 0 || event.isComposing) {
                return undefined;
            }
            switch (event.key) {
                case "ArrowDown":
                    set_active_index((active_index() + 1) % n);
                    return "moved";
                case "ArrowUp":
                    set_active_index(active_index() <= 0 ? n - 1 : active_index() - 1);
                    return "moved";
                case "Enter":
                    return event.shiftKey || event.ctrlKey || event.metaKey || event.altKey
                        ? undefined
                        : "select";
                case "Tab":
                    return event.shiftKey ? undefined : "select";
            }
            return is_escape_press(event) ? "close" : undefined;
        },
    };
}

// The id of an option, for aria-activedescendant.
export function typeahead_option_id(list_id: string, index: number): string {
    return `${list_id}-option-${index}`;
}

// Keeps the highlighted option in view as the arrow keys move it.
export function scroll_to_option(list_id: string, index: number): void {
    document
        .querySelector(`#${CSS.escape(typeahead_option_id(list_id, index))}`)
        ?.scrollIntoView({block: "nearest"});
}

// An option of a list whose field keeps the focus: the pointer
// highlights it, once it moves, and a click picks it.
export function TypeaheadOption(props: {
    list_id: string;
    index: number;
    // How many options there are, for a list that does not draw all.
    count?: number;
    navigation: TypeaheadNavigation;
    class: JSX.ClassValue;
    // For a list that keeps what was chosen in it.
    checked?: boolean | undefined;
    // Why it can't be picked.
    disabled_reason?: string | undefined;
    on_pick: () => void;
    children: JSX.Element;
}): JSX.Element {
    return (
        <div
            id={typeahead_option_id(props.list_id, props.index)}
            class={props.class}
            role="option"
            aria-setsize={props.count}
            aria-posinset={props.count === undefined ? undefined : props.index + 1}
            aria-selected={props.navigation.active_index() === props.index ? "true" : "false"}
            aria-checked={props.checked === undefined ? undefined : `${props.checked}`}
            aria-disabled={props.disabled_reason === undefined ? undefined : "true"}
            data-tooltip={props.disabled_reason}
            onMouseMove={() => {
                if (!props.navigation.mouse_moved()) {
                    props.navigation.set_mouse_moved(true);
                    props.navigation.set_active_index(props.index);
                }
            }}
            onMouseEnter={() => {
                if (props.navigation.mouse_moved()) {
                    props.navigation.set_active_index(props.index);
                }
            }}
            // Keep the focus in the field.
            onMouseDown={(event) => {
                event.preventDefault();
            }}
            onClick={() => {
                props.on_pick();
            }}
        >
            {props.children}
        </div>
    );
}

// The gap between a list and its field.
const FIELD_GAP = 4;

// How far up and down a list can reach: to the window's edges, or to
// those of what cuts it off, such as the sheet with the messages.
export function get_vertical_edges(menu: HTMLElement): {top: number; bottom: number} {
    let top = 0;
    let bottom = window.innerHeight;
    for (let parent = menu.parentElement; parent !== null; parent = parent.parentElement) {
        if (getComputedStyle(parent).overflowY !== "visible") {
            const edges = parent.getBoundingClientRect();
            top = Math.max(top, edges.top);
            bottom = Math.min(bottom, edges.bottom);
        }
    }
    return {top, bottom};
}

// Keeps a list within the room there is for it.
export function set_room(menu: HTMLElement, room: number): void {
    menu.style.setProperty("--typeahead-room", `${room}px`);
}

// How many options are drawn before the user goes further. No list
// shows more without scrolling.
const FIRST_OPTIONS = 10;

// Items under one heading, or without any.
type OptionGroup<T> = {
    heading: string | undefined;
    // Where the group starts in the list.
    start: number;
    items: T[];
};

export function TypeaheadList<T>(props: {
    id: string;
    label: string;
    items: readonly T[];
    // What was typed, which MatchedText marks in the items.
    query?: string | undefined;
    navigation: TypeaheadNavigation;
    on_select: (item: T, index: number) => void;
    render_item: (item: T) => JSX.Element;
    // The heading over the item. Items with the same one follow each
    // other, as one group.
    heading?: (item: T) => string | undefined;
    // A note after the item, such as "New".
    option_label?: (item: T) => string | undefined;
    // Whether an item is chosen, in a list that stays open.
    is_checked?: (item: T) => boolean;
    disabled_reason?: (item: T) => string | undefined;
    footer?: string | undefined;
    // Above the field, as the compose box's typeaheads open, under
    // it, in the flow of a popover that has its own frame, or where
    // the caller puts it, at the text cursor.
    placement?: "above" | "below" | "inline" | "caret";
    class?: string;
}): JSX.Element {
    // As the web app's ListWidget, the list draws the rest once the user
    // scrolls. People's pictures would load for all of them on every
    // key otherwise.
    const items = createMemo(() => props.items);
    const [is_scrolled, set_is_scrolled] = createSignal(() => {
        items();
        return false;
    });
    const drawn_items = createMemo(() =>
        is_scrolled() || props.navigation.active_index() >= FIRST_OPTIONS
            ? items()
            : items().slice(0, FIRST_OPTIONS),
    );
    const groups = createMemo((): OptionGroup<T>[] => {
        const result: OptionGroup<T>[] = [];
        for (const [index, item] of drawn_items().entries()) {
            const heading = props.heading?.(item);
            const last = result.at(-1);
            if (last !== undefined && last.heading === heading) {
                last.items.push(item);
            } else {
                result.push({heading, start: index, items: [item]});
            }
        }
        return result;
    });
    const heading_id = (group: OptionGroup<T>): string | undefined =>
        group.heading === undefined ? undefined : `${props.id}-heading-${group.start}`;
    createEffect(
        () => props.navigation.active_index(),
        (index) => {
            scroll_to_option(props.id, index);
        },
    );
    const render_option = (item: () => T, index: () => number): JSX.Element => (
        <TypeaheadOption
            list_id={props.id}
            index={index()}
            count={props.items.length}
            navigation={props.navigation}
            class={[
                "typeahead-item",
                {"current-option": props.navigation.active_index() === index()},
            ]}
            checked={props.is_checked?.(item())}
            disabled_reason={props.disabled_reason?.(item())}
            on_pick={() => {
                props.on_select(item(), index());
            }}
        >
            <MatchedQuery value={() => props.query ?? ""}>{props.render_item(item())}</MatchedQuery>
            <Show when={props.option_label?.(item())}>
                {(option_label) => <em class="typeahead-option-label">{option_label()}</em>}
            </Show>
        </TypeaheadOption>
    );
    let menu: HTMLDivElement | undefined;
    createEffect(items, () => {
        if (menu?.isConnected === true && (props.placement ?? "above") === "above") {
            set_room(
                menu,
                menu.getBoundingClientRect().bottom - get_vertical_edges(menu).top - FIELD_GAP,
            );
        }
    });
    return (
        <Show when={props.items.length > 0}>
            <div
                ref={(element) => {
                    menu = element;
                }}
                class={["typeahead-menu", `typeahead-${props.placement ?? "above"}`, props.class]}
            >
                <div
                    id={props.id}
                    class="typeahead-list"
                    role="listbox"
                    aria-label={props.label}
                    onScroll={(event) => {
                        if (event.currentTarget.scrollTop > 0) {
                            set_is_scrolled(true);
                        }
                    }}
                >
                    {/* Groups and rows are kept by position: suggestions are
                        rebuilt on each keystroke, as fresh objects for the
                        same items. */}
                    <For each={groups()} keyed={false}>
                        {(group) => (
                            <div
                                role={group().heading === undefined ? "none" : "group"}
                                aria-labelledby={heading_id(group())}
                            >
                                <Show when={group().heading}>
                                    {(heading) => (
                                        <div
                                            id={heading_id(group())}
                                            class="typeahead-heading"
                                            role="presentation"
                                            // Keep the focus in the field.
                                            onMouseDown={(event) => {
                                                event.preventDefault();
                                            }}
                                        >
                                            {heading()}
                                        </div>
                                    )}
                                </Show>
                                <For each={group().items} keyed={false}>
                                    {(item, position) =>
                                        render_option(item, () => group().start + position)
                                    }
                                </For>
                            </div>
                        )}
                    </For>
                </div>
                <Show when={props.footer}>
                    {(footer) => <p class="typeahead-footer">{footer()}</p>}
                </Show>
            </div>
        </Show>
    );
}

// One suggestion: an optional image or icon, the name, and a
// secondary text, as Zulip's typeahead_list_item template.
export function TypeaheadItem(props: {
    image?: JSX.Element;
    primary: JSX.Element;
    secondary?: string | undefined;
    // Server-rendered HTML, such as a channel's description.
    secondary_html?: string | undefined;
    // A person's pronouns, before the secondary text.
    pronouns?: string | undefined;
    primary_class?: string;
}): JSX.Element {
    return (
        <span class="typeahead-item-content">
            {props.image}
            <span class="typeahead-item-text">
                <strong dir="auto" class={["typeahead-item-primary", props.primary_class]}>
                    {props.primary}
                </strong>
                <Show when={props.pronouns}>
                    {(pronouns) => (
                        <span class="typeahead-item-secondary typeahead-item-pronouns">
                            {props.secondary === undefined ? pronouns() : `${pronouns()},`}
                        </span>
                    )}
                </Show>
                <Show when={props.secondary_html}>
                    {(html) => (
                        // The server renders it, such as a channel's
                        // description.
                        // eslint-disable-next-line solid/no-innerhtml
                        <span dir="auto" class="typeahead-item-secondary" innerHTML={html()} />
                    )}
                </Show>
                <Show when={props.secondary}>
                    {(secondary) => (
                        <span dir="auto" class="typeahead-item-secondary">
                            {secondary()}
                        </span>
                    )}
                </Show>
            </span>
        </span>
    );
}
