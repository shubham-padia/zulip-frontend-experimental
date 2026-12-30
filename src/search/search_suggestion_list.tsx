// The suggestions of a search: a listbox whose field keeps the focus, as
// with a TypeaheadList.

import type {JSX} from "@solidjs/web";
import {For, createEffect} from "solid-js";

import {$t} from "../i18n.ts";
import type {TypeaheadNavigation} from "../typeahead/typeahead_list.tsx";
import {TypeaheadOption, scroll_to_option} from "../typeahead/typeahead_list.tsx";

export function SearchSuggestions(props: {
    id: string;
    options: readonly string[];
    navigation: TypeaheadNavigation;
    on_pick: (search_string: string) => void;
    render_option: (search_string: () => string) => JSX.Element;
}): JSX.Element {
    let list: HTMLDivElement | undefined;
    // Keeps the highlighted option in view as the arrow keys move it.
    createEffect(
        () => props.navigation.active_index(),
        (index) => {
            if (index <= 0) {
                list!.scrollTop = 0;
                return;
            }
            scroll_to_option(props.id, index);
        },
    );
    return (
        <div
            ref={(element) => {
                list = element;
            }}
            id={props.id}
            class="search-suggestions"
            role="listbox"
            aria-label={$t({defaultMessage: "Search suggestions"})}
        >
            {/* Rows are kept by position: suggestions are rebuilt on each
                keystroke. */}
            <For each={props.options} keyed={false}>
                {(option, index) => (
                    <TypeaheadOption
                        list_id={props.id}
                        index={index}
                        navigation={props.navigation}
                        class="search-suggestion-row"
                        on_pick={() => {
                            props.on_pick(option());
                        }}
                    >
                        {props.render_option(option)}
                    </TypeaheadOption>
                )}
            </For>
        </div>
    );
}
