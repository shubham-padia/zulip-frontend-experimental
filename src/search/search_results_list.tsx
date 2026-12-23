// The list of the search window: a listbox whose options are in groups
// under headings. The field keeps the focus, as with a TypeaheadList.

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import type {TypeaheadNavigation} from "../typeahead/typeahead_list.tsx";
import {typeahead_option_id} from "../typeahead/typeahead_list.tsx";

import type {SearchGroup, SearchGroupKind, SearchOption} from "./search_results.ts";
import {group_options} from "./search_results.ts";

const group_titles: Record<SearchGroupKind, () => string> = {
    current_view: () => $t({defaultMessage: "Search in"}),
    topics: () => $t({defaultMessage: "Topics"}),
    channels: () => $t({defaultMessage: "Channels"}),
    people: () => $t({defaultMessage: "People"}),
    filters: () => $t({defaultMessage: "Filters"}),
    messages: () => $t({defaultMessage: "Messages"}),
};

function option_text(option: SearchOption): string | undefined {
    return option.kind === "suggestion" ? option.search_string : undefined;
}

function show_more_label(option: SearchOption): string {
    return option.kind === "show_more"
        ? $t({defaultMessage: "Show {count} more"}, {count: option.count})
        : "";
}

export function SearchResults(props: {
    id: string;
    groups: SearchGroup[];
    navigation: TypeaheadNavigation;
    on_pick: (option: SearchOption) => void;
    render_result: (search_string: () => string) => JSX.Element;
}): JSX.Element {
    const heading_id = createUniqueId();
    let list: HTMLDivElement | undefined;
    // Keeps the highlighted option in view as the arrow keys move it,
    // with the first one's heading.
    createEffect(
        () => props.navigation.active_index(),
        (index) => {
            if (index <= 0) {
                list!.scrollTop = 0;
                return;
            }
            document
                .querySelector(`#${CSS.escape(typeahead_option_id(props.id, index))}`)
                ?.scrollIntoView({block: "nearest"});
        },
    );
    // Where a group starts in the list of all suggestions.
    const group_start = (group_index: number): number =>
        props.groups.slice(0, group_index).flatMap((group) => group_options(group)).length;
    return (
        <div
            ref={(element) => {
                list = element;
            }}
            id={props.id}
            class="search-results"
            role="listbox"
            aria-label={$t({defaultMessage: "Search suggestions"})}
        >
            {/* Groups and rows are kept by position: suggestions are
                rebuilt on each keystroke. */}
            <For each={props.groups} keyed={false}>
                {(group, group_index) => (
                    <div role="group" aria-labelledby={`${heading_id}-${group_index}`}>
                        <div
                            id={`${heading_id}-${group_index}`}
                            class="search-results-heading"
                            role="presentation"
                        >
                            {group_titles[group().kind]()}
                        </div>
                        <For each={group_options(group())} keyed={false}>
                            {(option, position) => {
                                const index = (): number => group_start(group_index) + position;
                                return (
                                    <div
                                        id={typeahead_option_id(props.id, index())}
                                        class={[
                                            "search-result",
                                            {"search-result-more": option().kind === "show_more"},
                                        ]}
                                        role="option"
                                        aria-selected={
                                            props.navigation.active_index() === index()
                                                ? "true"
                                                : "false"
                                        }
                                        onMouseMove={() => {
                                            if (!props.navigation.mouse_moved()) {
                                                props.navigation.set_mouse_moved(true);
                                                props.navigation.set_active_index(index());
                                            }
                                        }}
                                        onMouseEnter={() => {
                                            if (props.navigation.mouse_moved()) {
                                                props.navigation.set_active_index(index());
                                            }
                                        }}
                                        // Keep the focus in the field.
                                        onMouseDown={(event) => {
                                            event.preventDefault();
                                        }}
                                        onClick={() => {
                                            props.on_pick(option());
                                        }}
                                    >
                                        <Show
                                            when={option_text(option())}
                                            fallback={show_more_label(option())}
                                        >
                                            {(search_string) => props.render_result(search_string)}
                                        </Show>
                                    </div>
                                );
                            }}
                        </For>
                    </div>
                )}
            </For>
        </div>
    );
}
