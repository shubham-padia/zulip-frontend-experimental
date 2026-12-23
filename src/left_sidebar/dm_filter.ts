// The filter of all the direct message conversations, whose keys also
// move a cursor through them, as zulip/zulip's pm_list.ts and ListCursor
// (Apache-2.0).

import type {Accessor} from "solid-js";
import {createMemo, createSignal} from "solid-js";

import type {Narrow} from "../narrow_url.ts";
import {open_narrow} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";

import type {DmList} from "./dm_list_data.ts";
import {active_conversation_key, get_dm_list} from "./dm_list_data.ts";

export type DmFilter = {
    text: Accessor<string>;
    dm_list: Accessor<DmList>;
    // The conversation under the cursor.
    highlighted_key: Accessor<string | undefined>;
    on_input: (text: string) => void;
    on_focus: (text: string) => void;
    on_blur: () => void;
    // Gives whether the key was one that the list handles.
    handle_key: (event: KeyboardEvent) => boolean;
};

export function create_dm_filter(narrow: () => Narrow | undefined): DmFilter {
    const {state} = use_app();
    const [text, set_text] = createSignal("");
    const active_dm_key = createMemo(() => active_conversation_key(narrow(), state));
    const dm_list = createMemo(() =>
        get_dm_list(state, {
            active_key: active_dm_key(),
            show_all: true,
            search_term: text().trim(),
        }),
    );

    // The cursor, which the arrow keys move while the filter has focus.
    // It starts on the first row, and shows once the user types or
    // moves it. key is undefined for the first row, and a row that the
    // list loses gives way to the first.
    const [cursor, set_cursor] = createSignal<{
        active: boolean;
        key: string | undefined;
        visible: boolean;
    }>({active: false, key: undefined, visible: false});
    const cursor_key = createMemo((): string | undefined => {
        const current = cursor();
        if (!current.active) {
            return undefined;
        }
        const items = dm_list().items;
        return items.some((item) => item.key === current.key) ? current.key : items[0]?.key;
    });
    const highlighted_key = (): string | undefined => (cursor().visible ? cursor_key() : undefined);
    function reset_cursor(filter: string): void {
        set_cursor({active: true, key: undefined, visible: filter !== ""});
    }
    function move_cursor(step: 1 | -1): void {
        const key = cursor_key();
        if (key === undefined) {
            return;
        }
        if (!cursor().visible) {
            set_cursor({active: true, key, visible: true});
            return;
        }
        const items = dm_list().items;
        const index = items.findIndex((item) => item.key === key) + step;
        const next = items[Math.max(0, Math.min(items.length - 1, index))];
        set_cursor({active: true, key: next?.key, visible: true});
    }

    function handle_key(event: KeyboardEvent): boolean {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            move_cursor(event.key === "ArrowDown" ? 1 : -1);
            return true;
        }
        if (event.key !== "Enter") {
            return false;
        }
        const item = dm_list().items.find((dm) => dm.key === cursor_key());
        if (item !== undefined) {
            event.preventDefault();
            open_narrow(state, {kind: "dm", user_ids: item.user_ids});
        }
        return true;
    }

    return {
        text,
        dm_list,
        highlighted_key,
        on_input(new_text) {
            set_text(new_text);
            reset_cursor(new_text);
        },
        on_focus: reset_cursor,
        on_blur() {
            set_cursor({active: false, key: undefined, visible: false});
        },
        handle_key,
    };
}
