// The navbar's search bar, with the behavior of zulip/zulip's
// web/src/search.ts and search_pill.ts (Apache-2.0): "/" opens it
// empty, suggesting the current view first; a typeahead suggests
// operators, channels, topics and people; picking a suggestion turns
// its terms into pills and narrows; Enter narrows to the pills and
// the text; Backspace or the left arrow at the start of the field
// focuses the last pill, where Backspace removes it and the arrows
// move between the pills; and Esc closes it, leaving a search for the
// view it searched in.

import "./search_box.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {
    For,
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    onSettled,
    untrack,
} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {CloseIcon, SearchIcon} from "../icons.tsx";
import {reading_order_key} from "../layout/page_direction.ts";
import type {NarrowCanonicalTerm, SearchTermSuggestion} from "../narrow_terms.ts";
import {
    convert_suggestion_to_term,
    parse_search_string,
    same_terms,
    term_to_suggestion,
    unparse_search_terms,
} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_from_terms, narrow_to_hash} from "../narrow_url.ts";
import {home_view_hash} from "../routing/home_view.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {with_plain_users} from "../state/plain_state.ts";
import {LONG_HOVER_DELAY_MS, TooltipHotkeys, create_tooltip} from "../tooltips/tooltip.tsx";
import {create_recency_snapshot} from "../typeahead/people_ranking.ts";
import type {TypeaheadNavigation} from "../typeahead/typeahead_list.tsx";
import {
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../typeahead/typeahead_list.tsx";

import {is_search_narrow} from "./filter_narrow_text.ts";
import {SearchPill, SearchSuggestionItem, read_typed_text} from "./search_pill.tsx";
import {get_search_suggestions} from "./search_suggestions.ts";

// The navbar's glass is a backdrop root: a backdrop-filter inside it
// blurs only the navbar, so the page under a menu there shows through
// sharply. So the suggestions go at the end of the page, where their
// Frosted glass blurs the page, placed under the field.
function SuggestionsLayer(props: {
    field: () => HTMLElement | undefined;
    children: JSX.Element;
}): JSX.Element {
    let layer: HTMLDivElement | undefined;
    function place(): void {
        const field = props.field();
        if (layer === undefined || field === undefined) {
            return;
        }
        const rect = field.getBoundingClientRect();
        layer.style.setProperty("top", `${rect.bottom}px`);
        layer.style.setProperty("left", `${rect.left}px`);
        layer.style.setProperty("width", `${rect.width}px`);
    }
    onSettled(() => {
        place();
        // The field widens as it takes the focus, opens over the
        // navbar on narrow screens, and moves with the window's width.
        const observer =
            typeof ResizeObserver === "undefined"
                ? undefined
                : new ResizeObserver(() => {
                      // Placing the layer in the next frame avoids the
                      // "ResizeObserver loop" error.
                      requestAnimationFrame(place);
                  });
        const field = props.field();
        if (field !== undefined) {
            observer?.observe(field);
        }
        observer?.observe(document.documentElement);
        return () => {
            observer?.disconnect();
        };
    });
    return (
        <Portal>
            <div
                ref={(element) => {
                    layer = element;
                }}
                class="search-box-suggestions-layer"
            >
                {props.children}
            </div>
        </Portal>
    );
}

type Contents = {pills: NarrowCanonicalTerm[]; text: string};

const empty_contents: Contents = {pills: [], text: ""};

// The pills and text for terms, as the web app's
// set_search_bar_contents: free text stays text, as does a term that
// is not valid, or an operator still to fill in at the end. "topic:"
// is one only when picked as an operator; else it is the general chat.
export function contents_from_suggestions(
    suggestions: readonly SearchTermSuggestion[],
    to_term: (suggestion: SearchTermSuggestion) => NarrowCanonicalTerm | undefined,
    picked_topic_operator = false,
): Contents & {has_invalid: boolean} {
    const pills: NarrowCanonicalTerm[] = [];
    const search_texts: string[] = [];
    const invalid_texts: string[] = [];
    let partial = "";
    for (const [index, suggestion] of suggestions.entries()) {
        const text = unparse_search_terms([suggestion]);
        if (
            index === suggestions.length - 1 &&
            suggestion.operator !== "search" &&
            suggestion.operand === "" &&
            text.endsWith(":") &&
            (suggestion.operator !== "topic" || picked_topic_operator)
        ) {
            partial = text;
            continue;
        }
        if (suggestion.operator === "search") {
            search_texts.push(text);
            continue;
        }
        const term = to_term(suggestion);
        if (term === undefined) {
            invalid_texts.push(text);
        } else if (pills.every((pill) => !same_terms([pill], [term]))) {
            pills.push(term);
        }
    }
    return {
        pills,
        text: [...search_texts, ...invalid_texts, ...(partial === "" ? [] : [partial])].join(" "),
        has_invalid: invalid_texts.length > 0,
    };
}

export function SearchBox(props: {narrow: Narrow | undefined}): JSX.Element {
    const {state, actions} = use_app();
    const list_id = createUniqueId();
    const context = make_narrow_url_context(state);
    const [pills, set_pills] = createSignal<NarrowCanonicalTerm[]>([]);
    const [text, set_text] = createSignal("");
    const [focused, set_focused] = createSignal(false);
    const [list_open, set_list_open_signal] = createSignal(false);
    // How recently people wrote, kept until the list closes.
    const recency = create_recency_snapshot(state);
    function set_list_open(open: boolean): void {
        if (!open) {
            recency.clear();
        }
        set_list_open_signal(open);
    }
    const [shaking, set_shaking] = createSignal(false);
    // On a narrow screen, the field is a button until it opens.
    const [expanded, set_expanded] = createSignal(false);
    // Whether the user changed the search since it opened, so that
    // leaving it keeps what they typed.
    let changed = false;
    let input: HTMLInputElement | undefined;
    let field: HTMLFormElement | undefined;
    let pill_list: HTMLDivElement | undefined;

    const to_term = (suggestion: SearchTermSuggestion): NarrowCanonicalTerm | undefined =>
        convert_suggestion_to_term(suggestion, context);

    // A search stays in the search bar, as in the web app, where it
    // keeps the bar open. Other views show in the title.
    function resting_contents(): Contents {
        const narrow = props.narrow;
        if (narrow?.kind !== "filter" || !is_search_narrow(narrow.terms, state)) {
            return empty_contents;
        }
        return contents_from_suggestions(
            narrow.terms.map((term) => term_to_suggestion(term)),
            to_term,
        );
    }

    function set_contents(contents: Contents): void {
        set_pills(contents.pills);
        set_text(contents.text);
        if (input !== undefined) {
            input.value = contents.text;
        }
    }

    createEffect(
        () => props.narrow,
        () => {
            untrack(() => {
                if (!focused()) {
                    set_contents(resting_contents());
                }
            });
            changed = false;
        },
    );

    const suggestions = createMemo((): string[] =>
        list_open()
            ? get_search_suggestions({
                  pill_terms: pills(),
                  text: text(),
                  narrow: props.narrow,
                  state: with_plain_users(state),
                  context,
                  get_recency: recency.get,
                  load_channel_topics: actions.load_channel_topics,
              })
            : [],
    );

    // Most keys leave it as it is, and then the suggestions that stay
    // in the list are not drawn again.
    const typed = createMemo(() => read_typed_text(text()), {
        equals: (a, b) =>
            a.has_operator === b.has_operator &&
            a.ends_in_topic_operator === b.ends_in_topic_operator,
    });

    // As in the web app, the first suggestion is highlighted once the
    // user types, so that Enter picks it. Before that, Enter searches
    // for the pills, unless the arrow keys or the mouse moved the
    // highlight.
    const base_navigation = create_typeahead_navigation(suggestions);
    const [key_moved, set_key_moved] = createSignal(false);
    createEffect(suggestions, () => {
        set_key_moved(false);
    });
    const highlighting = (): boolean =>
        text() !== "" || key_moved() || base_navigation.mouse_moved();
    const navigation: TypeaheadNavigation = {
        ...base_navigation,
        active_index: () => (highlighting() ? base_navigation.active_index() : -1),
    };

    // Where the user was when the field got the focus, or went by
    // searching since.
    let focused_hash = "";

    function narrow_to(terms: NarrowCanonicalTerm[]): void {
        window.location.hash = narrow_to_hash(
            narrow_from_terms(terms, state.current_user_id),
            context,
        );
        focused_hash = window.location.hash;
    }

    // The field keeps the focus after a search. As in the web app,
    // going elsewhere closes it, such as with the browser's back
    // button. Otherwise it would cover the navbar on a phone, with
    // the old search in it.
    onSettled(() => {
        const close_after_leaving = (): void => {
            if (focused() && window.location.hash !== focused_hash) {
                changed = false;
                set_list_open(false);
                const active = document.activeElement;
                if (active instanceof HTMLElement && field?.contains(active) === true) {
                    active.blur();
                }
            }
        };
        window.addEventListener("hashchange", close_after_leaving);
        return () => {
            window.removeEventListener("hashchange", close_after_leaving);
        };
    });

    function text_terms(search_text: string): NarrowCanonicalTerm[] | undefined {
        const terms: NarrowCanonicalTerm[] = [];
        for (const suggestion of parse_search_string(search_text)) {
            const term = to_term(suggestion);
            if (term === undefined) {
                return undefined;
            }
            terms.push(term);
        }
        return terms;
    }

    function shake(): void {
        set_shaking(true);
    }

    function close(): void {
        set_list_open(false);
        input?.blur();
    }

    // As the web app's exit_search: leaving a search goes to the view
    // it searched in; otherwise the search bar just closes.
    function exit_search(): void {
        const narrow = props.narrow;
        if (narrow?.kind === "filter" && is_search_narrow(narrow.terms, state)) {
            const without_search = narrow.terms.filter((term) => term.operator !== "search");
            const target = narrow_from_terms(without_search, state.current_user_id);
            const keeps_view =
                without_search.length > 0 &&
                (target.kind !== "filter" || !is_search_narrow(target.terms, state));
            // As the web app's "#", other searches go to the home view.
            window.location.hash = keeps_view
                ? narrow_to_hash(target, context)
                : home_view_hash(state);
        }
        changed = false;
        close();
        set_contents(resting_contents());
    }

    // Enter, with no suggestion highlighted.
    function search(): void {
        const terms = text_terms(text());
        if (terms === undefined) {
            shake();
            return;
        }
        const all_terms = [...pills(), ...terms];
        set_list_open(false);
        if (all_terms.length === 0) {
            // As in the web app, only Escape and the clear button leave
            // a search.
            if (resting_contents() === empty_contents) {
                exit_search();
            }
            return;
        }
        set_contents(
            contents_from_suggestions(
                all_terms.map((term) => term_to_suggestion(term)),
                to_term,
            ),
        );
        changed = false;
        narrow_to(all_terms);
    }

    function select(search_string: string): void {
        const contents = contents_from_suggestions(
            parse_search_string(search_string),
            to_term,
            typed().ends_in_topic_operator,
        );
        set_contents(contents);
        changed = true;
        if (contents.has_invalid) {
            shake();
        }
        input?.focus();
        const last = parse_search_string(contents.text).at(-1);
        // An operator to fill in, such as "sender:", keeps the
        // suggestions open for its operand.
        if (last !== undefined && last.operand === "") {
            set_list_open(true);
            return;
        }
        set_list_open(false);
        // The signals are not updated until this handler returns.
        const all_terms = [...contents.pills, ...(text_terms(contents.text) ?? [])];
        if (all_terms.length > 0) {
            changed = false;
            narrow_to(all_terms);
        }
    }

    function open(): void {
        set_expanded(true);
        // As in the web app, the search starts empty, and the
        // suggestions offer the current view first.
        if (!focused()) {
            set_contents(empty_contents);
            changed = false;
        }
        set_list_open(true);
        // The field shows once expanded, on a narrow screen.
        queueMicrotask(() => {
            input?.focus();
            input?.setSelectionRange(input.value.length, input.value.length);
        });
    }

    function remove_pill(index: number): void {
        set_pills(pills().filter((_pill, pill_index) => pill_index !== index));
        changed = true;
        set_list_open(true);
        input?.focus();
    }

    function change_pill(index: number, term: NarrowCanonicalTerm): void {
        set_pills(pills().map((pill, pill_index) => (pill_index === index ? term : pill)));
        changed = true;
        set_list_open(true);
        input?.focus();
    }

    // The pill at the index, or the field after the last pill.
    function focus_pill(index: number): void {
        const pill = pill_list?.querySelectorAll<HTMLElement>(":scope > .search-pill")[index];
        (pill ?? input)?.focus();
    }

    // As the web app's input_pill.ts: the arrows move between the
    // pills, and Backspace removes the focused one.
    function on_pill_keydown(event: KeyboardEvent): void {
        const pill = event.target;
        if (!(pill instanceof HTMLElement) || !pill.classList.contains("search-pill")) {
            return;
        }
        const index = [...(pill_list?.children ?? [])].indexOf(pill);
        switch (reading_order_key(event.key)) {
            case "ArrowLeft":
                event.preventDefault();
                focus_pill(Math.max(index - 1, 0));
                return;
            case "ArrowRight":
                event.preventDefault();
                focus_pill(index + 1);
                return;
            case "Backspace":
                event.preventDefault();
                remove_pill(index);
                return;
            case "Escape":
                event.preventDefault();
                event.stopPropagation();
                exit_search();
                return;
        }
        // Typing goes on in the field, rather than to the hotkeys.
        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
            input?.focus();
        }
    }

    function on_keydown(event: KeyboardEvent): void {
        if (event.isComposing) {
            return;
        }
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            exit_search();
            return;
        }
        const items = suggestions();
        // As in the web app, without suggestions the arrow keys go on
        // to the results. The feed's hotkeys take this same key press.
        if (items.length === 0 && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            close();
            return;
        }
        if (
            items.length > 0 &&
            !highlighting() &&
            (event.key === "ArrowDown" || event.key === "ArrowUp")
        ) {
            event.preventDefault();
            base_navigation.set_active_index(event.key === "ArrowDown" ? 0 : items.length - 1);
            set_key_moved(true);
            return;
        }
        if (items.length > 0) {
            const action = base_navigation.handle_key(event);
            if (action === "moved") {
                event.preventDefault();
                set_key_moved(true);
                return;
            }
            const selected = items[navigation.active_index()];
            if (action === "select" && selected !== undefined) {
                event.preventDefault();
                select(selected);
                return;
            }
        }
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            search();
            return;
        }
        // As in the web app, Backspace first focuses the pill, as a
        // sign that it is next to go.
        const at_start = input?.selectionStart === 0 && input.selectionEnd === 0;
        if (
            (event.key === "Backspace" || reading_order_key(event.key) === "ArrowLeft") &&
            at_start &&
            pills().length > 0
        ) {
            event.preventDefault();
            focus_pill(pills().length - 1);
        }
    }

    // As the web app's hotkey.ts, "/" opens the search bar, except
    // while typing, and Ctrl+K (Cmd+K on a Mac) even then.
    use_hotkeys({
        keys: ["/"],
        priority: hotkey_priority.app,
        run() {
            open();
            return true;
        },
    });
    use_hotkeys({
        keys: ["Ctrl+K", "Cmd+K"],
        priority: hotkey_priority.app,
        while_typing: true,
        run() {
            open();
            return true;
        },
    });

    const has_contents = (): boolean => pills().length > 0 || text() !== "";
    // As the web app's: the search button names its key, and the
    // close button has a delayed tooltip.
    const open_tooltip = create_tooltip({placement: "bottom"});
    const clear_tooltip = create_tooltip({placement: "bottom", delay_ms: LONG_HOVER_DELAY_MS});

    return (
        <div class={["search-box", {"search-box-expanded": expanded() || focused()}]}>
            <button
                {...open_tooltip.anchor_props}
                type="button"
                class="navbar-icon-button search-box-open-button"
                aria-label={$t({defaultMessage: "Search"})}
                onClick={() => {
                    open();
                }}
            >
                <SearchIcon class="app-icon" />
                <open_tooltip.Tooltip>
                    {() => (
                        <>
                            {$t({defaultMessage: "Search"})}
                            <TooltipHotkeys keys={["/"]} />
                        </>
                    )}
                </open_tooltip.Tooltip>
            </button>
            <form
                ref={(element) => {
                    field = element;
                }}
                class={["search-box-field", {"search-box-shake": shaking()}]}
                role="search"
                onSubmit={(event) => {
                    event.preventDefault();
                }}
                onAnimationEnd={() => {
                    set_shaking(false);
                }}
                onFocusIn={() => {
                    if (!focused()) {
                        focused_hash = window.location.hash;
                    }
                    set_focused(true);
                }}
                onFocusOut={(event) => {
                    if (
                        event.relatedTarget instanceof Node &&
                        event.currentTarget.contains(event.relatedTarget)
                    ) {
                        return;
                    }
                    set_focused(false);
                    set_list_open(false);
                    set_expanded(false);
                    if (!changed) {
                        set_contents(resting_contents());
                    }
                }}
                onClick={(event) => {
                    if (!(event.target instanceof HTMLButtonElement) && !list_open()) {
                        open();
                    }
                }}
            >
                <SearchIcon class="search-box-icon" />
                <div class="search-box-pills">
                    {/* The list holds only the pills, since a list may
                        hold only list items, not the input. */}
                    <div
                        ref={(element) => {
                            pill_list = element;
                        }}
                        class="search-box-pill-list"
                        role="list"
                        aria-label={$t({defaultMessage: "Search terms"})}
                        onKeyDown={on_pill_keydown}
                    >
                        <For each={pills()}>
                            {(pill, index) => (
                                <SearchPill
                                    term={pill}
                                    on_remove={() => {
                                        remove_pill(index());
                                    }}
                                    on_change={(term) => {
                                        change_pill(index(), term);
                                    }}
                                />
                            )}
                        </For>
                    </div>
                    <input
                        ref={(element) => {
                            input = element;
                        }}
                        class="search-box-input"
                        type="text"
                        autocomplete="off"
                        spellcheck="false"
                        enterkeyhint="search"
                        placeholder={pills().length === 0 ? $t({defaultMessage: "Search"}) : ""}
                        aria-label={$t({defaultMessage: "Search"})}
                        role="combobox"
                        aria-autocomplete="list"
                        aria-expanded={suggestions().length > 0 ? "true" : "false"}
                        aria-controls={list_id}
                        aria-activedescendant={
                            suggestions().length > 0 && navigation.active_index() >= 0
                                ? typeahead_option_id(list_id, navigation.active_index())
                                : undefined
                        }
                        onInput={(event) => {
                            set_text(event.currentTarget.value);
                            changed = true;
                            set_list_open(true);
                        }}
                        onKeyDown={on_keydown}
                    />
                </div>
                <Show
                    when={has_contents() || focused()}
                    fallback={
                        <kbd class="search-box-shortcut" aria-hidden="true">
                            /
                        </kbd>
                    }
                >
                    <button
                        {...clear_tooltip.anchor_props}
                        type="button"
                        class="search-box-clear"
                        aria-label={$t({defaultMessage: "Exit search"})}
                        onMouseDown={(event) => {
                            event.preventDefault();
                        }}
                        onClick={() => {
                            exit_search();
                        }}
                    >
                        <CloseIcon class="search-box-clear-icon" />
                        <clear_tooltip.Tooltip>
                            {() => $t({defaultMessage: "Close"})}
                        </clear_tooltip.Tooltip>
                    </button>
                </Show>
            </form>
            <Show when={suggestions().length > 0}>
                <SuggestionsLayer field={() => field}>
                    <TypeaheadList
                        id={list_id}
                        label={$t({defaultMessage: "Search suggestions"})}
                        items={suggestions()}
                        navigation={navigation}
                        on_select={select}
                        render_item={(search_string) => (
                            <SearchSuggestionItem
                                search_string={search_string}
                                typed={typed()}
                                context={context}
                            />
                        )}
                        placement="below"
                        class="search-box-typeahead"
                    />
                </SuggestionsLayer>
            </Show>
        </div>
    );
}
