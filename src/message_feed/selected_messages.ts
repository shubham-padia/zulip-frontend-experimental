// The first and last messages of the text selected in the feed. They
// and those between them stay in the page however far the user scrolls:
// the browser drops what is selected in a removed element, and copying
// reads the messages from the page.

import type {Accessor} from "solid-js";
import {createSignal, onSettled} from "solid-js";

import {message_id_of_row} from "../message_actions/message_click.ts";
import {array_compare} from "../util.ts";

import {analyze_selection} from "./copy_messages.ts";

type SelectedMessages = readonly [] | readonly [first_id: number, last_id: number];

export function create_selected_messages(
    get_feed: () => HTMLElement | undefined,
): Accessor<SelectedMessages> {
    const [selected, set_selected] = createSignal<SelectedMessages>([], {equals: array_compare});
    function read_selection(): SelectedMessages {
        const feed = get_feed();
        const selection = document.getSelection();
        if (feed === undefined || selection?.type !== "Range") {
            return [];
        }
        const {start_row, end_row} = analyze_selection(selection, feed);
        return start_row instanceof HTMLElement && end_row instanceof HTMLElement
            ? [message_id_of_row(start_row), message_id_of_row(end_row)]
            : [];
    }
    onSettled(() => {
        const on_selection_change = (): void => {
            set_selected(read_selection());
        };
        document.addEventListener("selectionchange", on_selection_change);
        return () => {
            document.removeEventListener("selectionchange", on_selection_change);
        };
    });
    return selected;
}
