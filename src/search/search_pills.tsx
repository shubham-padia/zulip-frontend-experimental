// The pills of the search bar, with their keys.

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {$t} from "../i18n.ts";
import {reading_order_key} from "../layout/page_direction.ts";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";

import {SearchPill} from "./search_pill.tsx";

export function SearchPills(props: {
    ref: (element: HTMLDivElement) => void;
    pills: NarrowCanonicalTerm[];
    on_remove: (index: number) => void;
    on_change: (index: number, term: NarrowCanonicalTerm) => void;
    // Focuses the pill at the index, or the field after the last pill.
    on_focus_pill: (index: number) => void;
    // Before a character that is typed on a pill, for the field.
    on_type: () => void;
    on_escape: () => void;
}): JSX.Element {
    // As the web app's input_pill.ts: the arrows move between the
    // pills, and Backspace removes the focused one.
    function on_pill_keydown(event: KeyboardEvent & {currentTarget: HTMLElement}): void {
        const pill = event.target;
        if (!(pill instanceof HTMLElement) || !pill.classList.contains("search-pill")) {
            return;
        }
        const index = [...event.currentTarget.children].indexOf(pill);
        switch (reading_order_key(event.key)) {
            case "ArrowLeft":
                event.preventDefault();
                props.on_focus_pill(Math.max(index - 1, 0));
                return;
            case "ArrowRight":
                event.preventDefault();
                props.on_focus_pill(index + 1);
                return;
            case "Backspace":
                event.preventDefault();
                props.on_remove(index);
                return;
            case "Escape":
                event.preventDefault();
                event.stopPropagation();
                props.on_escape();
                return;
        }
        // Typing goes on in the field, rather than to the hotkeys.
        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
            props.on_type();
        }
    }

    return (
        <div
            ref={props.ref}
            class="search-box-pill-list"
            role="list"
            aria-label={$t({defaultMessage: "Search terms"})}
            onKeyDown={on_pill_keydown}
        >
            <For each={props.pills}>
                {(pill, index) => (
                    <SearchPill
                        term={pill}
                        on_remove={() => {
                            props.on_remove(index());
                        }}
                        on_change={(term) => {
                            props.on_change(index(), term);
                        }}
                    />
                )}
            </For>
        </div>
    );
}
