// The cursor that the arrow keys in the user list's filter move through
// the list, as zulip/zulip's user_cursor (Apache-2.0). It shows once the
// user types or presses an arrow key.

import type {Accessor} from "solid-js";
import {createEffect, createSignal} from "solid-js";

export type BuddyCursor = {
    // The user at the cursor, shown or not.
    user_id: Accessor<number | undefined>;
    highlighted_user_id: Accessor<number | undefined>;
    set_visible: (is_visible: boolean) => void;
    reset: () => void;
    remove: () => void;
    step: (by: 1 | -1) => void;
    highlighted_row: () => HTMLElement | undefined;
};

export function create_buddy_cursor(options: {
    user_ids: Accessor<number[]>;
    // Undefined in a view that is not a narrow. Another narrow hides the
    // cursor.
    view_key: Accessor<string | undefined>;
    // Draws the row at the index, if it is not drawn yet.
    draw_row: (index: number) => void;
    get_list: () => HTMLElement | undefined;
}): BuddyCursor {
    const [cursor, set_cursor] = createSignal<number | undefined>(undefined);
    const [is_highlight_visible, set_is_highlight_visible] = createSignal(
        (previous = false) => options.view_key() === undefined && previous,
    );
    const highlighted_user_id = (): number | undefined =>
        is_highlight_visible() ? cursor() : undefined;

    function move_to(user_id: number | undefined): void {
        set_cursor(user_id);
        const index = user_id === undefined ? -1 : options.user_ids().indexOf(user_id);
        if (index !== -1) {
            options.draw_row(index);
        }
    }

    function reset(): void {
        move_to(options.user_ids()[0]);
    }

    function step(by: 1 | -1): void {
        const ids = options.user_ids();
        const current = cursor();
        if (current === undefined || !ids.includes(current)) {
            reset();
            set_is_highlight_visible(true);
            return;
        }
        // The first press shows the cursor where it is.
        if (!is_highlight_visible()) {
            set_is_highlight_visible(true);
            return;
        }
        const next = ids[ids.indexOf(current) + by];
        if (next !== undefined) {
            move_to(next);
        }
    }

    function row_element(user_id: number): HTMLElement | undefined {
        return (
            options
                .get_list()
                ?.querySelector<HTMLElement>(
                    `.buddy-row[data-user-id="${CSS.escape(String(user_id))}"]`,
                ) ?? undefined
        );
    }

    createEffect(highlighted_user_id, (user_id) => {
        if (user_id !== undefined) {
            row_element(user_id)?.scrollIntoView({block: "nearest"});
        }
    });

    return {
        user_id: cursor,
        highlighted_user_id,
        set_visible: set_is_highlight_visible,
        reset,
        remove() {
            set_cursor(undefined);
        },
        step,
        highlighted_row() {
            const user_id = highlighted_user_id();
            return user_id === undefined ? undefined : row_element(user_id);
        },
    };
}
