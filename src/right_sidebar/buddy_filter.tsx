// The field that filters the right sidebar's user list, with the keys
// that go through the list and open a conversation from it.

import "../controls/filter_field.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {SearchIcon} from "../icons.tsx";
import {open_narrow} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";

import type {BuddyCursor} from "./buddy_cursor.ts";

export function BuddyFilter(props: {
    input_ref: (element: HTMLInputElement) => void;
    text: string;
    on_change: (text: string) => void;
    cursor: BuddyCursor;
    // Called after Enter opened a conversation.
    on_open: () => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <label class="filter-field user-filter">
            <SearchIcon class="filter-field-icon" />
            <input
                ref={props.input_ref}
                class="filter-field-input user-filter-input"
                type="search"
                placeholder={$t({defaultMessage: "Filter users"})}
                aria-label={$t({defaultMessage: "Filter users"})}
                autocomplete="off"
                value={props.text}
                onFocus={() => {
                    props.cursor.reset();
                }}
                onBlur={() => {
                    props.cursor.remove();
                }}
                onInput={(event) => {
                    const text = event.currentTarget.value;
                    props.on_change(text);
                    props.cursor.set_visible(text.trim() !== "");
                }}
                onKeyDown={(event) => {
                    switch (event.key) {
                        case "Escape":
                            // Escape clears the filter first, as in
                            // the web app; with no filter it closes
                            // the sidebar overlay.
                            if (props.text !== "") {
                                event.stopPropagation();
                                props.on_change("");
                                props.cursor.set_visible(false);
                            }
                            return;
                        case "ArrowDown":
                        case "ArrowUp":
                            event.preventDefault();
                            props.cursor.step(event.key === "ArrowDown" ? 1 : -1);
                            return;
                        case "Enter": {
                            event.preventDefault();
                            const user_id = props.cursor.user_id();
                            if (user_id !== undefined) {
                                open_narrow(state, {kind: "dm", user_ids: [user_id]});
                                props.on_open();
                            }
                            return;
                        }
                        case "Tab": {
                            // After the arrow keys, Tab goes to the
                            // cursor's row.
                            const row = props.cursor.highlighted_row();
                            if (row !== undefined && !event.shiftKey) {
                                event.preventDefault();
                                row.focus();
                            }
                            return;
                        }
                    }
                }}
            />
        </label>
    );
}
