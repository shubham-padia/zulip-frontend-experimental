// Moves the focus to a field of the compose box.

import {createEffect, createSignal} from "solid-js";

import type {ComposeFocus} from "./compose_state.ts";

// Returns what asks for the focus. A field gets it once the box has
// rendered it.
export function use_field_focus(options: {
    is_open: () => boolean;
    // Those that the box shows now.
    get_fields: () => Record<ComposeFocus, HTMLElement | undefined>;
}): (field: ComposeFocus, open_picker?: boolean) => void {
    // A field to focus once the box has rendered it.
    // open_picker: also opens the channel picker, as Zulip does when
    // the box opens with no channel.
    const [focus_request, set_focus_request] = createSignal<{
        field: ComposeFocus;
        done: boolean;
        open_picker?: boolean;
    }>({field: "content", done: true}, {equals: false});
    function focus_field(field: ComposeFocus, open_picker = false): void {
        set_focus_request({field, done: false, open_picker});
    }
    createEffect(
        () => [focus_request(), options.is_open()] as const,
        ([request]) => {
            if (request.done) {
                return;
            }
            const fields = options.get_fields();
            const element = fields[request.field];
            if (element === undefined || !element.isConnected) {
                return;
            }
            request.done = true;
            element.focus();
            const picker_id = fields.channel?.getAttribute("popovertarget");
            if (request.open_picker === true && element === fields.channel && picker_id) {
                document
                    .querySelector<HTMLElement>(`[id="${CSS.escape(picker_id)}"]`)
                    ?.showPopover();
            }
            if (element instanceof HTMLTextAreaElement) {
                element.selectionStart = element.value.length;
                element.selectionEnd = element.value.length;
            }
        },
    );
    return focus_field;
}
