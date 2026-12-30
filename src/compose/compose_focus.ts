// Where the focus is in the compose box, for the keys that act on the
// feed from an empty box, as zulip/zulip's web/src/compose_state.ts
// (Apache-2.0).

import type {ComposeSnapshot} from "./compose_state.ts";

function cursor_is_at(textarea: HTMLTextAreaElement, position: number): boolean {
    return textarea.selectionStart === position && textarea.selectionEnd === position;
}

// As compose_state.focus_in_empty_compose: whether the focus is in
// an open, empty compose box, where ← is not for moving the cursor.
// In a recipient field, that field must be empty, too.
// With consider_start_of_whitespace_empty, only spaces and line
// breaks count as empty, too, with the cursor before them.
export function focus_in_empty_compose(
    compose: ComposeSnapshot,
    focused: Element | null,
    options: {consider_start_of_whitespace_empty?: boolean} = {},
): boolean {
    // A file that did not upload is in the text, but not in the content.
    const has_only_file = focused instanceof HTMLTextAreaElement && focused.value !== "";
    const is_empty =
        (compose.content === "" && !has_only_file) ||
        (options.consider_start_of_whitespace_empty === true &&
            compose.content.trim() === "" &&
            focused instanceof HTMLTextAreaElement &&
            cursor_is_at(focused, 0));
    if (!compose.open || !is_empty || focused === null || focused.closest(".compose") === null) {
        return false;
    }
    const {recipient} = compose;
    if (focused.classList.contains("compose-textarea")) {
        return true;
    }
    if (focused.classList.contains("topic-input")) {
        return recipient.kind === "channel" && recipient.topic === "";
    }
    if (focused.closest(".dm-recipient-field") !== null) {
        return recipient.kind === "dm" && recipient.user_ids.length === 0;
    }
    if (focused.classList.contains("channel-picker-button")) {
        return recipient.kind === "channel" && recipient.channel_id === undefined;
    }
    return false;
}

const keys_down = new Set(["ArrowDown", "PageDown", "End"]);
const keys_up = new Set(["ArrowUp", "PageUp", "Home"]);

// The keys that move through the feed from the compose box.
export const compose_leaving_keys: readonly string[] = [...keys_down, ...keys_up];

// Whether a key pressed in the compose box closes it to move through
// the feed, as in hotkey.ts process_hotkey: in an empty box, or where
// an arrow key would leave a restored draft that the user has not
// edited.
export function key_leaves_compose(
    key: string,
    compose: ComposeSnapshot,
    focused: Element | null,
): boolean {
    if (keys_down.has(key) && focus_in_empty_compose(compose, focused)) {
        return true;
    }
    if (
        keys_up.has(key) &&
        focus_in_empty_compose(compose, focused, {consider_start_of_whitespace_empty: true})
    ) {
        return true;
    }
    if (
        !compose.open ||
        !compose.is_unedited_restored_draft ||
        !(focused instanceof HTMLTextAreaElement) ||
        !focused.classList.contains("compose-textarea")
    ) {
        return false;
    }
    return (
        (key === "ArrowDown" && cursor_is_at(focused, compose.content.length)) ||
        (key === "ArrowUp" && cursor_is_at(focused, 0))
    );
}
