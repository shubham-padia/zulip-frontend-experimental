// A dropdown with a filter, for long or rich lists of options in
// settings, such as channels, languages and users, as zulip/zulip's
// dropdown_widget.ts and its templates (Apache-2.0), in the look of
// the "Tidy" settings redesign. A button shows the current value;
// it opens a list over itself, with a filter input for more than a
// few options. The arrow keys and Tab move through the list, Enter
// picks, and Esc closes the list only. Focus then returns to the
// button. Typing on the button opens the list with what was typed.

import "./settings_dropdown.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    flush,
    onCleanup,
} from "solid-js";

import {$t} from "../../i18n.ts";
import {ChannelIcon} from "../../icons.tsx";
import type {ChannelInfo} from "../../state/types.ts";
import {SelectChevronIcon} from "../settings_controls.tsx";

import {SettingsIconButton} from "./settings_icon_button.tsx";

export type SettingsDropdownOption<T extends number | string> = {
    value: T;
    name: string;
    // More names the filter matches, such as a language's code.
    aliases?: readonly string[];
    // A second, muted line under the name.
    description?: string;
    // A channel shows its privacy icon, in its color if the user is
    // subscribed.
    channel?: Pick<ChannelInfo, "invite_only" | "is_web_public"> & {color?: string};
    // The option that turns the setting off, such as no announcement
    // channel: the list shows "Disable" with a disabled icon, and the
    // button shows the name in italics.
    is_setting_disabled?: boolean;
    // Shown in italics, such as a default value.
    italic?: boolean;
    // Buttons for what else to do with the option, such as to delete
    // it, which close the list. As in the web app, they are for the
    // mouse; what they do needs another way for the keyboard.
    actions?: readonly SettingsDropdownOptionAction[];
};

export type SettingsDropdownOptionAction = {
    label: string;
    icon: (props: {class: string}) => JSX.Element;
    intent?: "neutral" | "danger";
    on_click: () => void;
};

// As the web app: the list shows a filter for more options than this,
// at most this many pixels of options, and renders them in batches
// as it scrolls, so that hundreds of options open quickly.
export const MIN_OPTIONS_TO_SHOW_SEARCH = 3;
const LIST_MAX_HEIGHT_PX = 210;
// The filter and its padding, which the list needs room for too.
const SEARCH_HEIGHT_PX = 50;
const RENDER_BATCH = 100;
const WINDOW_EDGE_PX = 8;

// The options whose name or an alias holds the filter, ignoring
// case, in their order, as the web app's dropdown filter.
export function filter_dropdown_options<T extends number | string>(
    options: readonly SettingsDropdownOption<T>[],
    query: string,
): SettingsDropdownOption<T>[] {
    const value = query.trim().toLowerCase();
    if (value === "") {
        return [...options];
    }
    return options.filter(
        (option) =>
            option.name.toLowerCase().includes(value) ||
            (option.aliases?.some((alias) => alias.toLowerCase().includes(value)) ?? false),
    );
}

// Where the list goes, as the web app's dropdown: over the button,
// downwards, when the full list fits below the button's top;
// otherwise above the button if there is more room there.
export function place_dropdown_list(
    button: {left: number; top: number; bottom: number},
    window_height: number,
    with_search: boolean,
): {top: number | undefined; bottom: number | undefined; list_height: number} {
    const search_height = with_search ? SEARCH_HEIGHT_PX : 0;
    const top_space = button.top - search_height - WINDOW_EDGE_PX;
    const bottom_space = window_height - button.top - search_height - WINDOW_EDGE_PX;
    if (bottom_space > LIST_MAX_HEIGHT_PX || bottom_space >= top_space) {
        return {
            top: button.top,
            bottom: undefined,
            list_height: Math.min(LIST_MAX_HEIGHT_PX, bottom_space),
        };
    }
    return {
        top: undefined,
        bottom: window_height - button.top,
        list_height: Math.min(LIST_MAX_HEIGHT_PX, top_space),
    };
}

function DisabledOptionIcon(props: {class: string}): JSX.Element {
    return (
        <svg
            class={props.class}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
        >
            <circle cx="12" cy="12" r="9" />
            <path d="M18.4 5.6 5.6 18.4" />
        </svg>
    );
}

function SelectedCheckIcon(props: {class: string}): JSX.Element {
    return (
        <svg
            class={props.class}
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            <path d="M3.5 8.5l3 3 6-7" />
        </svg>
    );
}

function OptionLabel<T extends number | string>(props: {
    option: SettingsDropdownOption<T>;
    // In the list, the option that turns the setting off says
    // "Disable", next to its icon.
    in_list: boolean;
}): JSX.Element {
    return (
        <span
            class={[
                "settings-dropdown-label",
                {
                    "settings-dropdown-italic":
                        props.option.italic === true || props.option.is_setting_disabled === true,
                    "settings-dropdown-disable-option": props.option.is_setting_disabled === true,
                },
            ]}
        >
            <Show when={props.option.channel}>
                {(channel) => (
                    <span class="settings-dropdown-channel-icon" style={{color: channel().color}}>
                        <ChannelIcon channel={channel()} class="settings-dropdown-icon" />
                    </span>
                )}
            </Show>
            <Show when={props.in_list && props.option.is_setting_disabled === true}>
                <DisabledOptionIcon class="settings-dropdown-icon" />
            </Show>
            <span class="settings-dropdown-name">
                {props.in_list && props.option.is_setting_disabled === true
                    ? $t({defaultMessage: "Disable"})
                    : props.option.name}
            </span>
        </span>
    );
}

function OptionActions(props: {
    actions: readonly SettingsDropdownOptionAction[];
    // Closes the list.
    on_close: () => void;
}): JSX.Element {
    return (
        <span
            class="settings-dropdown-option-actions"
            // Not a click on the option.
            onClick={(event) => {
                event.stopPropagation();
            }}
        >
            <For each={props.actions}>
                {(action) => (
                    <SettingsIconButton
                        label={action.label}
                        icon={action.icon}
                        intent={action.intent ?? "neutral"}
                        tabindex={-1}
                        on_click={() => {
                            props.on_close();
                            action.on_click();
                        }}
                    />
                )}
            </For>
        </span>
    );
}

export function SettingsDropdown<T extends number | string>(props: {
    id?: string;
    // For a dropdown without a <label for> its id.
    label?: string;
    value: T | undefined;
    options: readonly SettingsDropdownOption<T>[];
    on_change: (value: T) => void;
    disabled?: boolean;
    // Shown when the value is not one of the options.
    text_if_value_not_in_options?: string;
    search_placeholder?: string;
    // Shown when there are no options at all.
    no_options_text?: string;
    class?: string;
    // On the list, such as to give it a fixed width.
    list_class?: string;
}): JSX.Element {
    const list_id = createUniqueId();
    const [open, set_open] = createSignal(false);
    const [query, set_query] = createSignal("");
    const [active, set_active] = createSignal(0);
    const [render_limit, set_render_limit] = createSignal(RENDER_BATCH);
    let button: HTMLButtonElement | undefined;
    let popover: HTMLDivElement | undefined;
    let search: HTMLInputElement | undefined;
    let listbox: HTMLUListElement | undefined;
    let stop_listening: (() => void) | undefined;

    // Read once per change, since callers may build the options in
    // the prop's expression.
    const options = createMemo(() => props.options);
    const show_search = (): boolean => options().length > MIN_OPTIONS_TO_SHOW_SEARCH;
    const filtered = createMemo(() => filter_dropdown_options(options(), query()));
    const rendered = createMemo(() => filtered().slice(0, render_limit()));
    const current = createMemo(() => options().find((option) => option.value === props.value));
    const option_id = (index: number): string => `${list_id}-${index}`;
    const active_descendant = (): string | undefined =>
        filtered().length > 0 ? option_id(active()) : undefined;

    function place(): void {
        if (button === undefined || popover === undefined) {
            return;
        }
        const rect = button.getBoundingClientRect();
        const position = place_dropdown_list(rect, window.innerHeight, show_search());
        const left = Math.max(
            WINDOW_EDGE_PX,
            Math.min(rect.left, window.innerWidth - popover.offsetWidth - WINDOW_EDGE_PX),
        );
        popover.style.setProperty("left", `${left}px`);
        popover.style.setProperty("top", position.top === undefined ? "auto" : `${position.top}px`);
        popover.style.setProperty(
            "bottom",
            position.bottom === undefined ? "auto" : `${position.bottom}px`,
        );
        popover.style.setProperty("--settings-dropdown-list-height", `${position.list_height}px`);
    }

    function show(initial_query = ""): void {
        if (props.disabled === true || open() || popover === undefined) {
            return;
        }
        set_query(show_search() ? initial_query : "");
        set_render_limit(RENDER_BATCH);
        // With a filter, the first option is active, as in the web
        // app; without one, the current value is.
        const current_index = options().findIndex((option) => option.value === props.value);
        set_active(show_search() || current_index === -1 ? 0 : current_index);
        popover.showPopover();
        set_open(true);
        // Renders the options, so that the list is placed at its size.
        flush();
        place();
        (show_search() ? search : listbox)?.focus({preventScroll: true});
        listen_outside(popover);
    }

    function listen_outside(element: HTMLElement): void {
        const on_pointerdown = (event: PointerEvent): void => {
            const target = event.target;
            if (
                target instanceof Node &&
                (element.contains(target) || button?.contains(target) === true)
            ) {
                return;
            }
            close(false);
        };
        const on_layout_change = (event: Event): void => {
            if (event.target instanceof Node && element.contains(event.target)) {
                return;
            }
            if (button?.isConnected !== true) {
                close(false);
                return;
            }
            place();
        };
        document.addEventListener("pointerdown", on_pointerdown, {capture: true});
        window.addEventListener("scroll", on_layout_change, {capture: true});
        window.addEventListener("resize", on_layout_change);
        stop_listening = () => {
            document.removeEventListener("pointerdown", on_pointerdown, true);
            window.removeEventListener("scroll", on_layout_change, true);
            window.removeEventListener("resize", on_layout_change);
        };
    }

    function close(focus_button: boolean): void {
        if (!open()) {
            return;
        }
        stop_listening?.();
        stop_listening = undefined;
        set_open(false);
        if (popover?.isConnected === true) {
            popover.hidePopover();
        }
        if (focus_button) {
            button?.focus({preventScroll: true});
        }
    }

    function choose(option: SettingsDropdownOption<T> | undefined): void {
        if (option === undefined) {
            return;
        }
        close(true);
        if (option.value !== props.value) {
            props.on_change(option.value);
        }
    }

    function move_active(step: number): void {
        const count = filtered().length;
        if (count === 0) {
            return;
        }
        const next = (active() + step + count) % count;
        if (next >= render_limit()) {
            set_render_limit(next + 1);
        }
        set_active(next);
    }

    onCleanup(() => {
        stop_listening?.();
    });

    // Keeps the active option in view.
    createEffect(
        () => (open() ? active() : -1),
        (index) => {
            if (index >= 0) {
                listbox?.children[index]?.scrollIntoView?.({block: "nearest"});
            }
        },
    );

    function on_popover_keydown(event: KeyboardEvent): void {
        switch (event.key) {
            case "ArrowDown":
                move_active(1);
                break;
            case "ArrowUp":
                move_active(-1);
                break;
            // As in the web app, Tab moves through the options while
            // the filter keeps the focus.
            case "Tab":
                move_active(event.shiftKey ? -1 : 1);
                break;
            case "Enter":
                choose(filtered()[active()]);
                break;
            case "Escape":
                close(true);
                break;
            default:
                return;
        }
        // The keys are the list's: Esc must not also close the
        // settings overlay, nor Enter submit a form around it.
        event.preventDefault();
        event.stopPropagation();
    }

    function on_button_keydown(event: KeyboardEvent): void {
        if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter") {
            event.preventDefault();
            event.stopPropagation();
            show();
        } else if (
            event.key.length === 1 &&
            event.key !== " " &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey
        ) {
            event.preventDefault();
            event.stopPropagation();
            show(event.key);
        }
    }

    return (
        <div class={["settings-dropdown", props.class]}>
            <button
                ref={(element) => {
                    button = element;
                }}
                id={props.id}
                type="button"
                class="settings-dropdown-button"
                disabled={props.disabled}
                aria-label={props.label}
                aria-haspopup="listbox"
                aria-expanded={open() ? "true" : "false"}
                aria-controls={list_id}
                onClick={() => {
                    if (open()) {
                        close(false);
                    } else {
                        show();
                    }
                }}
                onKeyDown={on_button_keydown}
                // A press on the open dropdown's button closes it; the
                // focus stays in the list until then.
                onMouseDown={(event) => {
                    if (open()) {
                        event.preventDefault();
                    }
                }}
            >
                <Show
                    when={current()}
                    fallback={
                        <span class="settings-dropdown-label settings-dropdown-not-in-options">
                            <span class="settings-dropdown-name">
                                {props.text_if_value_not_in_options ?? ""}
                            </span>
                        </span>
                    }
                >
                    {(option) => <OptionLabel option={option()} in_list={false} />}
                </Show>
                <SelectChevronIcon class="settings-dropdown-chevron" />
            </button>
            <div
                ref={(element) => {
                    popover = element;
                }}
                class={["settings-dropdown-popover", props.list_class]}
                popover="manual"
                onKeyDown={on_popover_keydown}
                onFocusOut={(event) => {
                    const next = event.relatedTarget;
                    if (next instanceof Node && popover?.contains(next) === true) {
                        return;
                    }
                    close(false);
                }}
            >
                <Show when={show_search()}>
                    <input
                        ref={(element) => {
                            search = element;
                        }}
                        type="text"
                        class="settings-dropdown-search"
                        placeholder={props.search_placeholder ?? $t({defaultMessage: "Filter"})}
                        aria-label={props.search_placeholder ?? $t({defaultMessage: "Filter"})}
                        autocomplete="off"
                        spellcheck="false"
                        role="combobox"
                        aria-autocomplete="list"
                        aria-expanded="true"
                        aria-controls={list_id}
                        aria-activedescendant={active_descendant()}
                        value={query()}
                        onInput={(event) => {
                            set_query(event.currentTarget.value);
                            set_render_limit(RENDER_BATCH);
                            set_active(0);
                        }}
                    />
                </Show>
                <div
                    class="settings-dropdown-viewport"
                    onScroll={(event) => {
                        const viewport = event.currentTarget;
                        if (
                            viewport.scrollTop + viewport.clientHeight >=
                                viewport.scrollHeight - LIST_MAX_HEIGHT_PX &&
                            render_limit() < filtered().length
                        ) {
                            set_render_limit(render_limit() + RENDER_BATCH);
                        }
                    }}
                >
                    <ul
                        ref={(element) => {
                            listbox = element;
                        }}
                        id={list_id}
                        class="settings-dropdown-list"
                        role="listbox"
                        aria-label={props.label}
                        tabindex="-1"
                        aria-activedescendant={show_search() ? undefined : active_descendant()}
                    >
                        <Show when={open()}>
                            <For each={rendered()}>
                                {(option, index) => (
                                    <li
                                        id={option_id(index())}
                                        class={[
                                            "settings-dropdown-option",
                                            {
                                                "settings-dropdown-option-active":
                                                    active() === index(),
                                            },
                                        ]}
                                        role="option"
                                        aria-selected={
                                            option.value === props.value ? "true" : "false"
                                        }
                                        // Keep the focus in the filter.
                                        onMouseDown={(event) => {
                                            event.preventDefault();
                                        }}
                                        onClick={() => {
                                            choose(option);
                                        }}
                                    >
                                        <span class="settings-dropdown-option-content">
                                            <OptionLabel option={option} in_list={true} />
                                            <Show when={option.description}>
                                                {(description) => (
                                                    <span class="settings-dropdown-description">
                                                        {description()}
                                                    </span>
                                                )}
                                            </Show>
                                        </span>
                                        <Show when={option.actions}>
                                            {(option_actions) => (
                                                <OptionActions
                                                    actions={option_actions()}
                                                    on_close={() => {
                                                        close(true);
                                                    }}
                                                />
                                            )}
                                        </Show>
                                        <Show when={option.value === props.value}>
                                            <SelectedCheckIcon class="settings-dropdown-check" />
                                        </Show>
                                    </li>
                                )}
                            </For>
                        </Show>
                    </ul>
                    <Show when={open() && filtered().length === 0}>
                        <p class="settings-dropdown-empty">
                            {query().trim() === "" && props.no_options_text !== undefined
                                ? props.no_options_text
                                : $t({defaultMessage: "No matching results"})}
                        </p>
                    </Show>
                </div>
            </div>
        </div>
    );
}
