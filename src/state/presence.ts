// Users' presence, as in zulip/zulip's web/src/presence.ts
// (Apache-2.0). See https://zulip.com/api/update-presence. The state
// keeps the timestamps the server sends; a user's status follows from
// their age when the server sent them.

import type {ServerPresence} from "../api/register.ts";

import type {AppState, UserPresence} from "./types.ts";

export type PresenceStatus = "active" | "idle" | "offline";

type PresenceState = Pick<AppState, "presences" | "realm" | "current_user_id" | "user_settings">;

// As presence.status_from_raw: active if a client was active
// recently enough, else idle if one was idle recently enough.
function status_of(presence: UserPresence, offline_threshold_seconds: number): PresenceStatus {
    const age = (timestamp = 0): number => presence.server_timestamp - timestamp;
    if (age(presence.active_timestamp) < offline_threshold_seconds) {
        return "active";
    }
    if (age(presence.idle_timestamp) < offline_threshold_seconds) {
        return "idle";
    }
    return "offline";
}

// As presence.get_status: the current user sees themselves as active,
// or as offline if they do not share their presence.
export function presence_status(state: PresenceState, user_id: number): PresenceStatus {
    if (user_id === state.current_user_id) {
        return state.user_settings.presence_enabled ? "active" : "offline";
    }
    const presence = state.presences[user_id];
    if (presence === undefined) {
        return "offline";
    }
    return status_of(presence, state.realm.server_presence_offline_threshold_seconds);
}

// Applies a presence event's data. The event has no server time, so
// as in presence.update_info_from_event, a user keeps the server time
// of their previous data.
export function update_presences(
    draft: AppState,
    presences: Record<string, ServerPresence>,
    server_timestamp?: number,
): void {
    for (const [key, presence] of Object.entries(presences)) {
        const user_id = Number(key);
        draft.presences[user_id] = {
            active_timestamp: presence.active_timestamp,
            idle_timestamp: presence.idle_timestamp,
            server_timestamp: server_timestamp ?? draft.presences[user_id]?.server_timestamp ?? 0,
        };
    }
}

// Applies the presence data of a register or presence request, as
// presence.set_info. It has the users whose presence changed since
// last_update_id; the others' age is measured again from the new
// server time, so that those who went away go offline.
export function set_presences(
    draft: AppState,
    presences: Record<string, ServerPresence>,
    server_timestamp: number,
    last_update_id: number,
): void {
    draft.presence_last_update_id = last_update_id;
    const threshold = draft.realm.server_presence_offline_threshold_seconds;
    for (const [key, presence] of Object.entries(draft.presences)) {
        if (presences[key] === undefined && status_of(presence, threshold) !== "offline") {
            presence.server_timestamp = server_timestamp;
        }
    }
    update_presences(draft, presences, server_timestamp);
}
