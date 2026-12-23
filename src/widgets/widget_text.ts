// What the user is typing into a message's widget, such as a new poll
// option. The message's row goes away when the user scrolls far from
// it or opens another view, and the text is there when it comes back.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import type {AppState} from "../state/types.ts";

type WidgetField = "option" | "task" | "description" | "title";

const texts_by_state = new WeakMap<AppState, Map<string, string>>();

export function create_widget_text(
    state: AppState,
    message_id: number,
    field: WidgetField,
): [text: Accessor<string>, set_text: (text: string) => void] {
    const texts = texts_by_state.get(state) ?? new Map<string, string>();
    texts_by_state.set(state, texts);
    const key = `${message_id}:${field}`;
    const [text, set_text] = createSignal(texts.get(key) ?? "");
    return [
        text,
        (new_text) => {
            if (new_text === "") {
                texts.delete(key);
            } else {
                texts.set(key, new_text);
            }
            set_text(new_text);
        },
    ];
}
