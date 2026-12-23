// The compose box's keyboard shortcuts, as in zulip/zulip's
// web/src/hotkey.ts (Apache-2.0).

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {use_app} from "../state/app_context.ts";

import type {ComposeErrors} from "./compose_errors.ts";
import {compose_leaving_keys, key_leaves_compose} from "./compose_focus.ts";
import type {ComposeStartOptions} from "./compose_state.ts";
import {compose_controller} from "./compose_state.ts";
import type {MessagePreview} from "./message_preview.tsx";

export function use_compose_hotkeys(options: {
    errors: ComposeErrors;
    preview: MessagePreview;
    start: (options: ComposeStartOptions) => void;
    close: () => void;
}): void {
    const {state} = use_app();
    const {errors, preview} = options;
    const compose = compose_controller(state);

    // Esc closes the box, and Alt+P toggles preview mode.
    use_hotkeys({
        keys: ["Escape", "Alt+P"],
        priority: hotkey_priority.compose,
        while_typing: true,
        run(key) {
            if (key === "Alt+P") {
                const editor = compose.last_editor();
                if (editor !== undefined) {
                    editor.toggle_preview();
                    return true;
                }
            }
            if (!compose.is_open()) {
                return false;
            }
            if (key === "Alt+P") {
                preview.toggle();
                return true;
            }
            // As in Zulip, a first Esc clears an error.
            if (errors.error() !== undefined) {
                errors.clear();
                return true;
            }
            options.close();
            return true;
        },
    });
    // As Zulip's process_enter_key and process_cmd_or_ctrl_enter_key,
    // with the focus on the preview's button or nowhere. Enter alone
    // presses a button that has the focus.
    use_hotkeys({
        keys: ["Enter", "Ctrl+Enter", "Cmd+Enter"],
        priority: hotkey_priority.compose,
        run(key, event) {
            if (!preview.is_shown() || (key === "Enter" && event.target !== document.body)) {
                return false;
            }
            preview.handle_enter(event);
            return true;
        },
    });
    // The box's own menus and typeahead took their arrow keys before
    // this. The feed, which comes after the box, then handles the key.
    use_hotkeys({
        keys: compose_leaving_keys,
        priority: hotkey_priority.compose,
        while_typing: true,
        run(key) {
            if (key_leaves_compose(key, compose.snapshot(), document.activeElement)) {
                options.close();
            }
            return false;
        },
    });
    // c starts a new topic, x a new direct message.
    use_hotkeys({
        keys: ["C", "X"],
        priority: hotkey_priority.compose,
        run(key) {
            if (compose.is_open()) {
                return false;
            }
            options.start({
                message_type: key === "C" ? "channel" : "dm",
                trigger: "compose_hotkey",
                keep_composebox_empty: true,
            });
            return true;
        },
    });
}
