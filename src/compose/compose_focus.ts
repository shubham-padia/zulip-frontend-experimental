// Where the focus is in the compose box, for the keys that act on the
// feed from an empty box, as zulip/zulip's web/src/compose_state.ts
// (Apache-2.0).

import type {ComposeSnapshot} from "./compose_state.ts";

// As compose_state.focus_in_empty_compose: whether the focus is in
// an open, empty compose box, where ← is not for moving the cursor.
// In a recipient field, that field must be empty, too.
export function focus_in_empty_compose(compose: ComposeSnapshot, focused: Element | null): boolean {
    if (
        !compose.open ||
        compose.content !== "" ||
        focused === null ||
        focused.closest(".compose") === null
    ) {
        return false;
    }
    const {recipient} = compose;
    if (focused.classList.contains("compose-textarea")) {
        return true;
    }
    if (focused.classList.contains("topic-input")) {
        return recipient.kind === "channel" && recipient.topic === "";
    }
    if (focused.closest(".dm-recipient-pills") !== null) {
        return recipient.kind === "dm" && recipient.user_ids.length === 0;
    }
    if (focused.classList.contains("channel-picker-button")) {
        return recipient.kind === "channel" && recipient.channel_id === undefined;
    }
    return false;
}
