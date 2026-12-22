import {current_route} from "../routing/narrow_route.ts";
import type {AppContextValue} from "../state/app_context.ts";

import {opening_message_id} from "./first_unread.ts";
import {take_opening_place} from "./opening_place.ts";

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
    // After a reload, the view opens where the user was reading.
    const open_at_id =
        take_opening_place(state, route.narrow, route.anchor_message_id)?.message_id ??
        opening_message_id(state, route.narrow, route.anchor_message_id);
    try {
        await (open_at_id === undefined
            ? actions.load_narrow(route.narrow)
            : actions.load_narrow(route.narrow, open_at_id));
    } catch {
        // The feed shows the failure.
    }
}
