// Whether the user used this window recently, which start_activity
// keeps, for features that leave the screen alone while nobody
// looks at it, as zulip/zulip's activity.client_is_active.

import type {AppState} from "./types.ts";

export type ClientActivity = {is_active: boolean};

const activity_by_state = new WeakMap<AppState, ClientActivity>();

export function client_activity(state: AppState): ClientActivity {
    let activity = activity_by_state.get(state);
    if (activity === undefined) {
        activity = {is_active: true};
        activity_by_state.set(state, activity);
    }
    return activity;
}
