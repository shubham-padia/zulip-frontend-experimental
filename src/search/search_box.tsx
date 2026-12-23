// The navbar's search bar. It shows the search of the current view,
// as the web app's, and opens the window where the user searches: "/"
// and Ctrl+K open it empty, and a click with the current search in it.

import "./search_box.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {SearchIcon} from "../icons.tsx";
import type {SearchTermSuggestion} from "../narrow_terms.ts";
import {convert_suggestion_to_term, term_to_suggestion} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_from_terms, narrow_to_hash} from "../narrow_url.ts";
import {home_view_hash} from "../routing/home_view.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";

import {is_search_narrow} from "./filter_narrow_text.ts";
import {ExitSearchButton, OpenSearchButton} from "./search_box_buttons.tsx";
import {contents_from_suggestions, empty_contents} from "./search_contents.ts";
import type {SearchContents} from "./search_contents.ts";
import {SearchPillContent} from "./search_pill.tsx";
import {SearchWindow} from "./search_window.tsx";

export function SearchBox(props: {narrow: Narrow | undefined}): JSX.Element {
    const {state} = use_app();
    const context = make_narrow_url_context(state);
    // What the window starts with, while it is open.
    const [opened_with, set_opened_with] = createSignal<SearchContents>();
    // What had the focus before the window took it.
    let opener: Element | null = null;

    // A search stays in the search bar, as in the web app. Other views
    // show in the title.
    const contents = createMemo((): SearchContents => {
        const narrow = props.narrow;
        if (narrow?.kind !== "filter" || !is_search_narrow(narrow.terms, state)) {
            return empty_contents;
        }
        return contents_from_suggestions(
            narrow.terms.map((term) => term_to_suggestion(term)),
            (suggestion: SearchTermSuggestion) => convert_suggestion_to_term(suggestion, context),
        );
    });
    const has_search = (): boolean => contents() !== empty_contents;

    // The view that the current search searches in, if any.
    function searched_view_hash(): string | undefined {
        const narrow = props.narrow;
        if (narrow?.kind !== "filter" || !is_search_narrow(narrow.terms, state)) {
            return undefined;
        }
        const without_search = narrow.terms.filter((term) => term.operator !== "search");
        const target = narrow_from_terms(without_search, state.current_user_id);
        return without_search.length > 0 &&
            (target.kind !== "filter" || !is_search_narrow(target.terms, state))
            ? narrow_to_hash(target, context)
            : undefined;
    }

    // As the web app's exit_search. As its "#", a search of no view
    // goes to the home view.
    function exit_search(): void {
        window.location.hash = searched_view_hash() ?? home_view_hash(state);
    }

    function open(start: SearchContents): void {
        opener = document.activeElement;
        set_opened_with(start);
    }

    function close(reason: "narrowed" | "cancelled"): void {
        set_opened_with(undefined);
        const focused_before = opener;
        opener = null;
        if (reason === "cancelled") {
            // Once the window is gone, as it keeps the focus in it.
            queueMicrotask(() => {
                if (focused_before instanceof HTMLElement && focused_before.isConnected) {
                    focused_before.focus({preventScroll: true});
                }
            });
        }
    }

    // As the web app's hotkey.ts, "/" opens the search, except while
    // typing, and Ctrl+K (Cmd+K on a Mac) even then.
    use_hotkeys({
        keys: ["/"],
        priority: hotkey_priority.app,
        run() {
            open(empty_contents);
            return true;
        },
    });
    use_hotkeys({
        keys: ["Ctrl+K", "Cmd+K"],
        priority: hotkey_priority.app,
        while_typing: true,
        run() {
            open(empty_contents);
            return true;
        },
    });
    // From the results, Esc goes back to the view that was searched.
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.app,
        run() {
            const hash = searched_view_hash();
            if (hash === undefined) {
                return false;
            }
            window.location.hash = hash;
            return true;
        },
    });

    return (
        <div class="search-box">
            <OpenSearchButton
                on_click={() => {
                    open(empty_contents);
                }}
            />
            <div class="search-box-field">
                <button
                    type="button"
                    class="search-box-button"
                    aria-haspopup="dialog"
                    onClick={() => {
                        open(contents());
                    }}
                >
                    <SearchIcon class="search-box-icon" />
                    <span class={has_search() ? "visually-hidden" : "search-box-placeholder"}>
                        {$t({defaultMessage: "Search"})}
                    </span>
                    <Show when={has_search()}>
                        <span class="search-box-pills">
                            <For each={contents().pills}>
                                {(term) => (
                                    <span class="search-pill search-box-pill">
                                        <SearchPillContent term={term} />
                                    </span>
                                )}
                            </For>
                            <span dir="auto" class="search-box-text">
                                {contents().text}
                            </span>
                        </span>
                    </Show>
                </button>
                <Show
                    when={has_search()}
                    fallback={
                        <kbd class="search-box-shortcut" aria-hidden="true">
                            /
                        </kbd>
                    }
                >
                    <ExitSearchButton on_click={exit_search} />
                </Show>
            </div>
            <Show when={opened_with()}>
                {(initial_contents) => (
                    <SearchWindow
                        narrow={props.narrow}
                        initial_contents={initial_contents()}
                        on_close={close}
                    />
                )}
            </Show>
        </div>
    );
}
