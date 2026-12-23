// The window of the search, with the behavior of zulip/zulip's
// web/src/search.ts and search_pill.ts (Apache-2.0): it suggests the
// current view, operators, channels, topics and people; picking one
// narrows to it, with its terms as pills; Enter narrows to the pills
// and the text; Backspace or the left arrow at the start of the field
// focuses the last pill, where Backspace removes it and the arrows
// move between the pills. Unlike the web app's list under the search
// bar, it groups what it suggests, and closes once it narrows.

import "./search_window.css";

import type {JSX} from "@solidjs/web";
import {
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    deep,
    merge,
    onSettled,
    untrack,
} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon, SearchIcon} from "../icons.tsx";
import {OverlayModal} from "../layout/overlay_modal.tsx";
import {reading_order_key} from "../layout/page_direction.ts";
import type {NarrowCanonicalTerm, SearchTermSuggestion} from "../narrow_terms.ts";
import {convert_suggestion_to_term, parse_search_string, same_terms} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_from_terms, narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {
    plain_channels,
    plain_unsubscribed_channels,
    with_plain_users,
} from "../state/plain_state.ts";
import type {LazySnapshot} from "../typeahead/lazy_snapshot.ts";
import {create_recency_snapshot} from "../typeahead/people_ranking.ts";
import type {Recency} from "../typeahead/people_ranking.ts";
import type {TypeaheadNavigation} from "../typeahead/typeahead_list.tsx";
import {create_typeahead_navigation, typeahead_option_id} from "../typeahead/typeahead_list.tsx";

import {contents_from_suggestions} from "./search_contents.ts";
import type {SearchContents} from "./search_contents.ts";
import {SearchFilterChips} from "./search_filter_chips.tsx";
import {SearchPills} from "./search_pills.tsx";
import {SearchResultRow} from "./search_result_row.tsx";
import type {SearchGroupKind, SearchOption} from "./search_results.ts";
import {group_options, group_suggestions_by_kind} from "./search_results.ts";
import {SearchResults} from "./search_results_list.tsx";
import {current_narrow_lines, get_search_suggestions} from "./search_suggestions.ts";
import {read_typed_text} from "./suggestion_descriptions.ts";

// The recency of people and topics, and up to which older message.
type RecencyAsOf = {
    oldest_message_id: number | undefined;
    snapshot: LazySnapshot<Recency>;
};

export function SearchWindow(props: {
    // The current view, to search in it.
    narrow: Narrow | undefined;
    initial_contents: SearchContents;
    // Closes the window, either for a view that it opened, or to go
    // back to what the user did before.
    on_close: (reason: "narrowed" | "cancelled") => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const list_id = createUniqueId();
    // Plain copies, as with the users, since a word is looked for in
    // all channels and topics on every key.
    const plain_topics = createMemo(() => deep(state.topics), {lazy: true});
    const searched_state = merge(with_plain_users(state), {
        get channels() {
            return plain_channels(state);
        },
        get unsubscribed_channels() {
            return plain_unsubscribed_channels(state);
        },
        get topics() {
            return plain_topics();
        },
    });
    const context = make_narrow_url_context(searched_state);
    // The window starts with what the search bar has when it opens.
    const initial = untrack(() => props.initial_contents);
    const [pills, set_pills] = createSignal<NarrowCanonicalTerm[]>(initial.pills);
    const [text, set_text] = createSignal(initial.text);
    // How recently people wrote and topics had messages. Kept until
    // the user types on, as older messages arrive, so that suggestions
    // don't move under the highlight.
    const recency = createMemo((previous?: RecencyAsOf): RecencyAsOf => {
        text();
        const oldest_message_id = untrack(() => state.recent_view_history.oldest_message_id);
        return previous !== undefined && previous.oldest_message_id === oldest_message_id
            ? previous
            : {oldest_message_id, snapshot: create_recency_snapshot(state)};
    });
    const get_recency = (): Recency => recency().snapshot.get();
    const [shaking, set_shaking] = createSignal(false);
    // An operator that a filter button added, to fill in.
    const [chosen_operator, set_chosen_operator] = createSignal<string>();
    let input: HTMLInputElement | undefined;
    let pill_list: HTMLDivElement | undefined;

    const to_term = (suggestion: SearchTermSuggestion): NarrowCanonicalTerm | undefined =>
        convert_suggestion_to_term(suggestion, context);

    function set_contents(contents: SearchContents): void {
        set_pills(contents.pills);
        set_text(contents.text);
        if (input !== undefined) {
            input.value = contents.text;
        }
    }

    // Most keys leave it as it is, and then the suggestions that stay
    // in the list are not drawn again.
    const typed = createMemo(() => read_typed_text(text()), {
        equals: (a, b) =>
            a.has_operator === b.has_operator &&
            a.ends_in_topic_operator === b.ends_in_topic_operator,
    });

    const current_view = createMemo(
        () =>
            new Set(
                current_narrow_lines(props.narrow, state.current_user_id).map((line) =>
                    line.join(" "),
                ),
            ),
    );
    const is_empty = (): boolean => pills().length === 0 && text().trim() === "";
    const is_plain_text = (): boolean =>
        pills().length === 0 && text().trim() !== "" && !typed().has_operator;
    // The groups that show all their suggestions, until the user types.
    const [expanded, set_expanded] = createSignal((): ReadonlySet<SearchGroupKind> => {
        text();
        return new Set();
    });
    const suggestions = createMemo(() =>
        get_search_suggestions({
            pill_terms: pills(),
            text: text(),
            narrow: props.narrow,
            state: searched_state,
            context,
            get_recency,
            load_channel_topics: actions.load_channel_topics,
            // Many people must not leave out the topics.
            ...(is_plain_text() && {limit: Infinity}),
        }),
    );
    const groups = createMemo(() =>
        group_suggestions_by_kind({
            suggestions: suggestions(),
            current_view: is_empty() ? current_view() : new Set(),
            typed: typed(),
            is_plain_text: is_plain_text(),
            expanded: expanded(),
        }),
    );
    const options = createMemo(() => groups().flatMap((group) => group_options(group)));
    // What names are matched against: the words that are not an operator.
    const query = createMemo(() =>
        parse_search_string(text())
            .map((term) => term.operand)
            .join(" "),
    );

    // As in the web app, the first suggestion is highlighted once the
    // user types, so that Enter picks it. Before that, Enter searches
    // for the pills, unless the arrow keys or the mouse moved the
    // highlight.
    const base_navigation = create_typeahead_navigation(options);
    const [key_moved, set_key_moved] = createSignal(false);
    createEffect(options, () => {
        set_key_moved(false);
    });
    const highlighting = (): boolean =>
        text() !== "" || key_moved() || base_navigation.mouse_moved();
    const navigation: TypeaheadNavigation = {
        ...base_navigation,
        active_index: () => (highlighting() ? base_navigation.active_index() : -1),
    };

    async function load_history(): Promise<void> {
        try {
            await actions.load_recent_view_history();
        } catch {
            // It suggests from the messages that it has.
        }
    }

    // The web app has loaded this history since it started, and suggests
    // its topics.
    onSettled(() => {
        void load_history();
    });

    // Going elsewhere, such as with the browser's back button, closes it.
    // The event of a change from just before it opened may still come.
    onSettled(() => {
        const opened_at = window.location.hash;
        const close_after_leaving = (): void => {
            if (window.location.hash !== opened_at) {
                props.on_close("narrowed");
            }
        };
        window.addEventListener("hashchange", close_after_leaving);
        return () => {
            window.removeEventListener("hashchange", close_after_leaving);
        };
    });

    function narrow_to(terms: NarrowCanonicalTerm[]): void {
        window.location.hash = narrow_to_hash(
            narrow_from_terms(terms, state.current_user_id),
            context,
        );
        props.on_close("narrowed");
    }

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

    // Enter, with no suggestion highlighted.
    function search(): void {
        const terms = text_terms(text());
        if (terms === undefined) {
            set_shaking(true);
            return;
        }
        const all_terms = [...pills(), ...terms];
        if (all_terms.length === 0) {
            // Only its button and Escape leave a search.
            props.on_close("cancelled");
            return;
        }
        narrow_to(all_terms);
    }

    function show_more(kind: SearchGroupKind): void {
        const index = base_navigation.active_index();
        set_expanded(new Set([...expanded(), kind]));
        // On the first of those it adds, once they are there.
        queueMicrotask(() => {
            base_navigation.set_active_index(index);
        });
    }

    function pick(option: SearchOption, keep_open = false): void {
        if (option.kind === "show_more") {
            show_more(option.group_kind);
        } else {
            select(option.search_string, keep_open);
        }
    }

    function select(search_string: string, asked_to_keep_open: boolean): void {
        const contents = contents_from_suggestions(
            parse_search_string(search_string),
            to_term,
            typed().ends_in_topic_operator,
        );
        // Someone who searches in the current view, or chose a filter,
        // goes on to say what to search for.
        const keep_open =
            asked_to_keep_open ||
            chosen_operator() !== undefined ||
            (is_empty() && current_view().has(search_string));
        set_contents(contents);
        set_chosen_operator(undefined);
        input?.focus();
        if (contents.has_invalid) {
            set_shaking(true);
            return;
        }
        // An operator to fill in, such as "sender:", needs its operand.
        const last = parse_search_string(contents.text).at(-1);
        if (keep_open || last?.operand === "") {
            return;
        }
        // The signals are not updated until this handler returns.
        const all_terms = [...contents.pills, ...(text_terms(contents.text) ?? [])];
        if (all_terms.length > 0) {
            narrow_to(all_terms);
        }
    }

    function remove_pill(index: number): void {
        set_pills(pills().filter((_pill, pill_index) => pill_index !== index));
        input?.focus();
    }

    function change_pill(index: number, term: NarrowCanonicalTerm): void {
        set_pills(pills().map((pill, pill_index) => (pill_index === index ? term : pill)));
        input?.focus();
    }

    function toggle_filter(term: NarrowCanonicalTerm): void {
        const without = pills().filter((pill) => !same_terms([pill], [term]));
        set_pills(without.length < pills().length ? without : [...pills(), term]);
        input?.focus();
    }

    function add_operator(operator: string): void {
        const before = text().trim();
        set_contents({pills: pills(), text: before === "" ? operator : `${before} ${operator}`});
        set_chosen_operator(operator);
        input?.focus();
    }

    // The pill at the index, or the field after the last pill.
    function focus_pill(index: number): void {
        const pill = pill_list?.querySelectorAll<HTMLElement>(":scope > .search-pill")[index];
        (pill ?? input)?.focus();
    }

    function on_keydown(event: KeyboardEvent): void {
        if (event.isComposing) {
            return;
        }
        // The text itself, whatever is highlighted.
        if (event.key === "Enter" && event.shiftKey) {
            event.preventDefault();
            search();
            return;
        }
        const items = options();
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
                pick(selected, event.key === "Tab");
                return;
            }
        }
        if (event.key === "Enter") {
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

    const topic_timestamp = (channel_id: number, topic: string): number | undefined => {
        const message_id = get_recency().channel_topics.get(channel_id)?.get(topic);
        return message_id === undefined ? undefined : state.messages[message_id]?.timestamp;
    };

    return (
        <OverlayModal
            class="search-window"
            label={$t({defaultMessage: "Search"})}
            // The search bar gives the focus back.
            opener={null}
            on_close={() => {
                props.on_close("cancelled");
            }}
            on_open={() => {
                input?.focus();
                input?.setSelectionRange(input.value.length, input.value.length);
            }}
        >
            <form
                class={["search-window-content", {"search-window-shake": shaking()}]}
                role="search"
                onSubmit={(event) => {
                    event.preventDefault();
                }}
                onAnimationEnd={() => {
                    set_shaking(false);
                }}
            >
                <div
                    class="search-window-field"
                    onClick={(event) => {
                        if (event.target === event.currentTarget) {
                            input?.focus();
                        }
                    }}
                >
                    <SearchIcon class="search-window-icon" />
                    <div class="search-box-pills">
                        {/* The list holds only the pills, since a list may
                            hold only list items, not the input. */}
                        <SearchPills
                            ref={(element) => {
                                pill_list = element;
                            }}
                            pills={pills()}
                            on_remove={remove_pill}
                            on_change={change_pill}
                            on_focus_pill={focus_pill}
                            on_type={() => {
                                input?.focus();
                            }}
                        />
                        <input
                            ref={(element) => {
                                input = element;
                                element.value = initial.text;
                            }}
                            class="search-window-input"
                            type="text"
                            autocomplete="off"
                            spellcheck="false"
                            enterkeyhint="search"
                            placeholder={
                                pills().length === 0
                                    ? $t({defaultMessage: "Search"})
                                    : $t({defaultMessage: "Search for words"})
                            }
                            aria-label={$t({defaultMessage: "Search"})}
                            role="combobox"
                            aria-autocomplete="list"
                            aria-expanded={options().length > 0 ? "true" : "false"}
                            aria-controls={list_id}
                            aria-activedescendant={
                                options().length > 0 && navigation.active_index() >= 0
                                    ? typeahead_option_id(list_id, navigation.active_index())
                                    : undefined
                            }
                            onInput={(event) => {
                                set_text(event.currentTarget.value);
                                if (event.currentTarget.value.trim() === "") {
                                    set_chosen_operator(undefined);
                                }
                            }}
                            onKeyDown={on_keydown}
                        />
                    </div>
                    <Show
                        when={pills().length > 0 && text().trim() === ""}
                        fallback={
                            <button
                                type="button"
                                class="search-window-close"
                                onClick={() => {
                                    props.on_close("cancelled");
                                }}
                            >
                                {/* Both are its name, so that saying what
                                    it shows presses it. */}
                                <span class="visually-hidden">{$t({defaultMessage: "Close"})}</span>{" "}
                                <kbd>Esc</kbd>
                                <CloseIcon class="search-window-close-icon" />
                            </button>
                        }
                    >
                        <Button variant="primary" size="small" onClick={search}>
                            {$t({defaultMessage: "Search"})}
                        </Button>
                    </Show>
                </div>
                <SearchFilterChips
                    pills={pills()}
                    on_toggle={toggle_filter}
                    on_add_operator={add_operator}
                />
                <SearchResults
                    id={list_id}
                    groups={groups()}
                    navigation={navigation}
                    on_pick={pick}
                    render_result={(search_string) => (
                        <SearchResultRow
                            search_string={search_string()}
                            typed={typed()}
                            query={query()}
                            context={context}
                            topic_timestamp={topic_timestamp}
                        />
                    )}
                />
                <SearchWindowKeys can_search_text={is_plain_text()} />
            </form>
        </OverlayModal>
    );
}

// The keys of the list, for those who have a keyboard.
function SearchWindowKeys(props: {can_search_text: boolean}): JSX.Element {
    return (
        <p class="search-window-keys" aria-hidden="true">
            <span>
                <kbd>↑</kbd> <kbd>↓</kbd> {$t({defaultMessage: "to move"})}
            </span>
            <span>
                <kbd>Enter</kbd> {$t({defaultMessage: "to open"})}
            </span>
            <Show when={props.can_search_text}>
                <span>
                    <kbd>Shift</kbd> <kbd>Enter</kbd> {$t({defaultMessage: "to search messages"})}
                </span>
            </Show>
        </p>
    );
}
