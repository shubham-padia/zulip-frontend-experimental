import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {leave_card_view} from "../routing/history_depth.ts";

// Drafts, scheduled messages and reminders are overlays in Zulip. So
// Esc closes them, back to the view before them, before the compose
// box or the home view sees the key.
export function use_card_view_hotkeys(extra_keys: string[] = []): void {
    use_hotkeys({
        keys: ["Escape", ...extra_keys],
        priority: hotkey_priority.overlay,
        run() {
            leave_card_view();
            return true;
        },
    });
}
