// A select with a search box, for long lists such as time zones, as
// zulip/zulip's dropdown_widget.ts (Apache-2.0): a button that shows
// the chosen option and opens a list under it, with a filter input
// that takes the focus. The arrow keys move through the list, Enter
// picks, and Escape or a click outside closes it.

import "./settings_search_dropdown.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t} from "../../i18n.ts";
import {remove_diacritics} from "../../typeahead/typeahead.ts";

export type SearchDropdownOption = {value: string; label: string};

// Options whose label has every word of the query, ignoring case,
// accents and underscores.
export function filter_dropdown_options(
    options: readonly SearchDropdownOption[],
    query: string,
): SearchDropdownOption[] {
    const normalize = (text: string): string =>
        remove_diacritics(text).toLowerCase().replaceAll("_", " ");
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return options.filter((option) => {
        const label = normalize(option.label);
        return words.every((word) => label.includes(word));
    });
}

export function SettingsSearchDropdown(props: {
    id?: string;
    value: string;
    options: readonly SearchDropdownOption[];
    on_change: (value: string) => void;
    search_placeholder: string;
    // Shown when the value is not one of the options.
    placeholder: string;
    disabled?: boolean;
    class?: string;
}): JSX.Element {
    const list_id = createUniqueId();
    const [open, set_open] = createSignal(false);
    const [query, set_query] = createSignal("");
    const [active, set_active] = createSignal(0);
    let root: HTMLDivElement | undefined;
    let button: HTMLButtonElement | undefined;
    let list: HTMLUListElement | undefined;

    const filtered = createMemo(() => filter_dropdown_options(props.options, query()));
    const selected_label = (): string =>
        props.options.find((option) => option.value === props.value)?.label ?? props.placeholder;

    function show(): void {
        set_query("");
        const index = props.options.findIndex((option) => option.value === props.value);
        set_active(Math.max(0, index));
        set_open(true);
    }

    function close(focus_button: boolean): void {
        set_open(false);
        if (focus_button) {
            button?.focus();
        }
    }

    function choose(option: SearchDropdownOption | undefined): void {
        if (option === undefined) {
            return;
        }
        close(true);
        if (option.value !== props.value) {
            props.on_change(option.value);
        }
    }

    // Keeps the active option in view.
    createEffect(
        () => (open() ? active() : -1),
        (index) => {
            if (index >= 0) {
                list?.children[index]?.scrollIntoView?.({block: "nearest"});
            }
        },
    );

    function on_search_keydown(event: KeyboardEvent): void {
        const count = filtered().length;
        switch (event.key) {
            case "ArrowDown":
                event.preventDefault();
                set_active(count === 0 ? 0 : (active() + 1) % count);
                break;
            case "ArrowUp":
                event.preventDefault();
                set_active(count === 0 ? 0 : (active() - 1 + count) % count);
                break;
            case "Enter":
                event.preventDefault();
                choose(filtered()[active()]);
                break;
            case "Escape":
                event.preventDefault();
                // Not the settings overlay or a dialog around it.
                event.stopPropagation();
                close(true);
                break;
            case "Tab":
                close(false);
                break;
        }
    }

    return (
        <div
            ref={(element) => {
                root = element;
            }}
            class={["settings-search-dropdown", props.class]}
            onFocusOut={(event) => {
                if (!(event.relatedTarget instanceof Node && root?.contains(event.relatedTarget))) {
                    set_open(false);
                }
            }}
        >
            <button
                ref={(element) => {
                    button = element;
                }}
                id={props.id}
                type="button"
                class="settings-search-dropdown-button"
                disabled={props.disabled}
                aria-haspopup="listbox"
                aria-expanded={open() ? "true" : "false"}
                onClick={() => {
                    if (open()) {
                        close(false);
                    } else {
                        show();
                    }
                }}
            >
                <span class="settings-search-dropdown-value">{selected_label()}</span>
            </button>
            <Show when={open()}>
                <div class="settings-search-dropdown-menu">
                    <input
                        ref={(element) => {
                            queueMicrotask(() => {
                                element.focus();
                            });
                        }}
                        type="text"
                        class="settings-search-dropdown-search"
                        placeholder={props.search_placeholder}
                        aria-label={props.search_placeholder}
                        autocomplete="off"
                        role="combobox"
                        aria-controls={list_id}
                        aria-expanded="true"
                        aria-activedescendant={
                            filtered().length > 0 ? `${list_id}-${active()}` : undefined
                        }
                        value={query()}
                        onInput={(event) => {
                            set_query(event.currentTarget.value);
                            set_active(0);
                        }}
                        onKeyDown={on_search_keydown}
                    />
                    <Show when={filtered().length === 0}>
                        <p class="settings-search-dropdown-empty">
                            {$t({defaultMessage: "No matching results"})}
                        </p>
                    </Show>
                    <ul
                        ref={(element) => {
                            list = element;
                        }}
                        id={list_id}
                        class="settings-search-dropdown-list"
                        role="listbox"
                    >
                        <For each={filtered()}>
                            {(option, index) => (
                                <li
                                    id={`${list_id}-${index()}`}
                                    class={[
                                        "settings-search-dropdown-option",
                                        {
                                            "settings-search-dropdown-option-active":
                                                active() === index(),
                                        },
                                    ]}
                                    role="option"
                                    aria-selected={option.value === props.value ? "true" : "false"}
                                    onMouseMove={() => {
                                        set_active(index());
                                    }}
                                    // Keep the focus in the search box.
                                    onMouseDown={(event) => {
                                        event.preventDefault();
                                    }}
                                    onClick={() => {
                                        choose(option);
                                    }}
                                >
                                    {option.label}
                                </li>
                            )}
                        </For>
                    </ul>
                </div>
            </Show>
        </div>
    );
}
