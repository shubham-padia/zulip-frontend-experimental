// A spectator's settings change here only, and as an event from the
// server would change them.

import type {ServerEvent} from "../api/server_events.ts";
import {apply_settings_events} from "../settings/settings_data.ts";

import {apply_events} from "./events.ts";
import type {AppState} from "./types.ts";

export function apply_spectator_setting(draft: AppState, property: string, value: unknown): void {
    const event: ServerEvent = {id: -1, type: "user_settings", op: "update", property, value};
    apply_settings_events(draft.settings_data, [event]);
    apply_events(draft, [event]);
}
