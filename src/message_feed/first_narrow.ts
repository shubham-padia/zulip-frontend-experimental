import {current_route} from "../routing/narrow_route.ts";
import type {AppContextValue} from "../state/app_context.ts";
import {take_reading_place} from "../storage/reading_place_storage.ts";

import {opening_message_id} from "./first_unread.ts";
import {select_when_opened} from "./follow_moved_messages.ts";

// Drawing the app takes a while, so the first narrow's messages are
// requested before it, and are on their way by the time the feed asks
// for them. This writes to the store, which Solid does not allow
// while it draws components, so it must be called outside of them.
export async function load_first_narrow({
    state,
    actions,
}: Pick<AppContextValue, "state" | "actions">): Promise<void> {
    const route = current_route(state);
    if (route.kind !== "narrow") {
        return;
    }
    // The page reloaded itself while the user was reading here.
    const reading_at_id = take_reading_place(window.location.hash);
    if (reading_at_id !== undefined) {
        select_when_opened(route.narrow, reading_at_id);
    }
    const open_at_id = opening_message_id(
        state,
        route.narrow,
        reading_at_id ?? route.anchor_message_id,
    );
    try {
        await (open_at_id === undefined
            ? actions.load_narrow(route.narrow)
            : actions.load_narrow(route.narrow, open_at_id));
    } catch {
        // The feed shows the failure.
    }
}
