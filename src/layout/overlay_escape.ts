import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";

// Esc closes a full-screen overlay, even from a filter or form in it,
// before the compose box or a sidebar under it sees the key.
export function use_overlay_escape(
    overlay: () => HTMLElement | undefined,
    on_close: () => void,
): void {
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.overlay,
        while_typing: true,
        overlay,
        run() {
            on_close();
            return true;
        },
    });
}
