// The top of the left sidebar while it is zoomed in to all of a
// channel's topics, as Zulip's #left-sidebar-modal and
// web/templates/filter_topics.hbs: a way back to the channels, and
// a filter for the topics.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {ArrowLeftIcon, CloseIcon, SearchIcon} from "../icons.tsx";

export function ZoomedTopicsHeader(props: {
    search_text: string;
    on_search_input: (text: string) => void;
    on_back: () => void;
    input_ref: (element: HTMLInputElement) => void;
}): JSX.Element {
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
            <label class="left-sidebar-filter">
                <SearchIcon class="left-sidebar-filter-icon" />
                <input
                    ref={(element) => {
                        props.input_ref(element);
                    }}
                    type="text"
                    class="left-sidebar-filter-input left-sidebar-topic-filter-input"
                    placeholder={$t({defaultMessage: "Filter topics"})}
                    aria-label={$t({defaultMessage: "Filter topics"})}
                    autocomplete="off"
                    value={props.search_text}
                    onInput={(event) => {
                        props.on_search_input(event.currentTarget.value);
                    }}
                    onKeyDown={(event) => {
                        // As in Zulip, Esc clears the filter and leaves
                        // it; another Esc goes back to the channels.
                        if (event.key === "Escape") {
                            event.preventDefault();
                            event.stopPropagation();
                            props.on_search_input("");
                            event.currentTarget.blur();
                        }
                    }}
                />
                <Show when={props.search_text !== ""}>
                    <button
                        type="button"
                        class="left-sidebar-filter-clear"
                        aria-label={$t({defaultMessage: "Clear filter"})}
                        onClick={() => {
                            props.on_search_input("");
                        }}
                    >
                        <CloseIcon class="left-sidebar-filter-clear-icon" />
                    </button>
                </Show>
            </label>
        </div>
    );
}
