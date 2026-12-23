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

import "./typeahead_list.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, createSignal} from "solid-js";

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
// highlight returns to the first item when the items change.
export function create_typeahead_navigation(items: () => readonly unknown[]): TypeaheadNavigation {
    const current_items = createMemo(items);
    const [active_index, set_active_index] = createSignal(() => {
        current_items();
        return 0;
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
                    set_active_index((active_index() - 1 + n) % n);
                    return "moved";
                case "Enter":
                    return event.shiftKey || event.ctrlKey || event.metaKey || event.altKey
                        ? undefined
                        : "select";
                case "Tab":
                    return event.shiftKey ? undefined : "select";
                case "Escape":
                    return "close";
            }
            return undefined;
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
    navigation: TypeaheadNavigation;
    class: JSX.ClassValue;
    on_pick: () => void;
    children: JSX.Element;
}): JSX.Element {
    return (
        <div
            id={typeahead_option_id(props.list_id, props.index)}
            class={props.class}
            role="option"
            aria-selected={props.navigation.active_index() === props.index ? "true" : "false"}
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

// How many options are drawn at once. No list shows more without
// scrolling.
const FIRST_OPTIONS = 10;

// The items to draw. Those in view come first, and the others once the
// browser has shown them, so that a long list does not delay what the
// user types. Until then, the others stay as they were, which keeps
// the scrollbar in place.
function create_drawn_items<T>(items: () => readonly T[]): () => readonly T[] {
    const [shown_items, set_shown_items] = createSignal<readonly T[]>([]);
    createEffect(items, (current) => {
        if (current.length <= FIRST_OPTIONS) {
            return undefined;
        }
        let timer: ReturnType<typeof setTimeout> | undefined;
        const frame = requestAnimationFrame(() => {
            timer = setTimeout(() => {
                set_shown_items(() => current);
            }, 0);
        });
        return () => {
            cancelAnimationFrame(frame);
            clearTimeout(timer);
        };
    });
    return createMemo((previous: readonly T[] = []): readonly T[] => {
        const current = items();
        return current.length <= FIRST_OPTIONS || shown_items() === current
            ? current
            : [
                  ...current.slice(0, FIRST_OPTIONS),
                  ...previous.slice(FIRST_OPTIONS, current.length),
              ];
    });
}

export function TypeaheadList<T>(props: {
    id: string;
    label: string;
    items: readonly T[];
    navigation: TypeaheadNavigation;
    on_select: (item: T, index: number) => void;
    render_item: (item: T) => JSX.Element;
    // A note after the item, such as "New".
    option_label?: (item: T) => string | undefined;
    footer?: string | undefined;
    // Above the field, as the compose box's typeaheads open, under
    // it, or in the flow of a popover that has its own frame.
    placement?: "above" | "below" | "inline";
    class?: string;
}): JSX.Element {
    const drawn_items = create_drawn_items(() => props.items);
    createEffect(
        () => {
            // One past the first options may not be drawn yet.
            const index = props.navigation.active_index();
            return index < FIRST_OPTIONS || index < drawn_items().length ? index : undefined;
        },
        (index) => {
            if (index !== undefined) {
                scroll_to_option(props.id, index);
            }
        },
    );
    return (
        <Show when={props.items.length > 0}>
            <div class={["typeahead-menu", `typeahead-${props.placement ?? "above"}`, props.class]}>
                <div id={props.id} class="typeahead-list" role="listbox" aria-label={props.label}>
                    {/* Rows are kept by position: suggestions are rebuilt on
                        each keystroke, as fresh objects for the same items. */}
                    <For each={drawn_items()} keyed={false}>
                        {(item, index) => (
                            <TypeaheadOption
                                list_id={props.id}
                                index={index}
                                navigation={props.navigation}
                                class="typeahead-item"
                                on_pick={() => {
                                    props.on_select(item(), index);
                                }}
                            >
                                {props.render_item(item())}
                                <Show when={props.option_label?.(item())}>
                                    {(option_label) => (
                                        <em class="typeahead-option-label">{option_label()}</em>
                                    )}
                                </Show>
                            </TypeaheadOption>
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
