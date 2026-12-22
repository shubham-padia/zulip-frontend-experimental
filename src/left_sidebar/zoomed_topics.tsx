// The top of the left sidebar while it is zoomed in to all of a
// channel's topics, as Zulip's #left-sidebar-modal and
// web/templates/filter_topics.hbs: a way back to the channels, and
// a filter for the topics. Typing "is:" in the filter suggests the
// resolved and followed filters, which then show as a pill, as
// Zulip's topic_filter_pill.ts.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {ArrowLeftIcon, CloseIcon, SearchIcon} from "../icons.tsx";
import {
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../typeahead/typeahead_list.tsx";

import type {RowCursor} from "./row_cursor.ts";
import type {TopicStateFilter} from "./topic_list_data.ts";
import {matching_topic_state_filters} from "./topic_list_data.ts";

function topic_state_filter_label(filter: TopicStateFilter): string {
    switch (filter) {
        case "-is:resolved":
            return $t({defaultMessage: "unresolved"});
        case "is:resolved":
            return $t({defaultMessage: "resolved"});
        case "is:followed":
            return $t({defaultMessage: "followed"});
    }
    return $t({defaultMessage: "unfollowed"});
}

export function ZoomedTopicsHeader(props: {
    search_text: string;
    on_search_input: (text: string) => void;
    state_filter: TopicStateFilter | undefined;
    on_state_filter: (filter: TopicStateFilter | undefined) => void;
    // Whether the channel has resolved topics to filter by.
    allow_resolved_filters: boolean;
    on_back: () => void;
    // Moves through the topics below, while no filters are suggested.
    cursor: RowCursor;
    input_ref: (element: HTMLInputElement) => void;
}): JSX.Element {
    const list_id = createUniqueId();
    let input: HTMLInputElement | undefined;
    const suggestions = createMemo(() =>
        matching_topic_state_filters(
            props.search_text.trim(),
            props.state_filter,
            props.allow_resolved_filters,
        ),
    );
    const navigation = create_typeahead_navigation(suggestions);
    const choose = (filter: TopicStateFilter): void => {
        props.on_state_filter(filter);
        props.on_search_input("");
    };
    return (
        <div class="left-sidebar-top left-sidebar-topics-zoomed-top">
            <button
                type="button"
                class="left-sidebar-topics-back"
                onClick={() => {
                    props.on_back();
                }}
            >
                <ArrowLeftIcon class="left-sidebar-topics-back-icon" />
                <span>{$t({defaultMessage: "Back to channels"})}</span>
            </button>
            {/* Not a label, whose clicks would also press the pill's
                button. A click on the field's padding focuses the text. */}
            <div
                class="left-sidebar-filter left-sidebar-topic-filter"
                onClick={(event) => {
                    if (event.target === event.currentTarget) {
                        input?.focus();
                    }
                }}
            >
                <SearchIcon class="left-sidebar-filter-icon" />
                <Show when={props.state_filter}>
                    {(filter) => (
                        <span class="topic-filter-pill">
                            {topic_state_filter_label(filter())}
                            <button
                                type="button"
                                class="topic-filter-pill-remove"
                                aria-label={$t({defaultMessage: "Remove filter"})}
                                onClick={() => {
                                    props.on_state_filter(undefined);
                                    input?.focus();
                                }}
                            >
                                <CloseIcon class="topic-filter-pill-remove-icon" />
                            </button>
                        </span>
                    )}
                </Show>
                <input
                    ref={(element) => {
                        input = element;
                        props.input_ref(element);
                    }}
                    type="text"
                    class="left-sidebar-filter-input left-sidebar-topic-filter-input"
                    placeholder={
                        props.state_filter === undefined
                            ? $t({defaultMessage: "Filter topics"})
                            : undefined
                    }
                    aria-label={$t({defaultMessage: "Filter topics"})}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-controls={list_id}
                    aria-expanded={suggestions().length > 0 ? "true" : "false"}
                    aria-activedescendant={
                        suggestions().length > 0
                            ? typeahead_option_id(list_id, navigation.active_index())
                            : undefined
                    }
                    autocomplete="off"
                    value={props.search_text}
                    onInput={(event) => {
                        props.on_search_input(event.currentTarget.value);
                    }}
                    onFocus={() => {
                        props.cursor.reset(
                            props.search_text.trim() !== "" || props.state_filter !== undefined,
                        );
                    }}
                    onBlur={() => {
                        props.cursor.clear();
                    }}
                    onKeyDown={(event) => {
                        const action = navigation.handle_key(event);
                        if (action === "select") {
                            const filter = suggestions()[navigation.active_index()];
                            if (filter !== undefined) {
                                event.preventDefault();
                                choose(filter);
                            }
                            return;
                        }
                        if (action === "moved") {
                            event.preventDefault();
                            return;
                        }
                        if (props.cursor.handle_key(event)) {
                            return;
                        }
                        // As in Zulip, Esc clears the filter and its
                        // pill, and leaves it; another Esc goes back
                        // to the channels.
                        if (event.key === "Escape") {
                            event.preventDefault();
                            event.stopPropagation();
                            props.on_search_input("");
                            props.on_state_filter(undefined);
                            event.currentTarget.blur();
                            return;
                        }
                        // As in Zulip's pill fields, Backspace at the
                        // start removes the pill.
                        if (
                            event.key === "Backspace" &&
                            event.currentTarget.selectionStart === 0 &&
                            event.currentTarget.selectionEnd === 0
                        ) {
                            props.on_state_filter(undefined);
                        }
                    }}
                />
                <Show when={props.search_text !== "" || props.state_filter !== undefined}>
                    <button
                        type="button"
                        class="left-sidebar-filter-clear"
                        aria-label={$t({defaultMessage: "Clear filter"})}
                        onClick={() => {
                            props.on_search_input("");
                            props.on_state_filter(undefined);
                            input?.focus();
                        }}
                    >
                        <CloseIcon class="left-sidebar-filter-clear-icon" />
                    </button>
                </Show>
                <TypeaheadList
                    id={list_id}
                    label={$t({defaultMessage: "Topic filters"})}
                    items={suggestions()}
                    navigation={navigation}
                    on_select={(filter) => {
                        choose(filter);
                    }}
                    render_item={(filter) => (
                        <span class="typeahead-item-content">
                            {topic_state_filter_label(filter)}
                        </span>
                    )}
                    placement="below"
                    class="topic-filter-typeahead"
                />
            </div>
        </div>
    );
}
