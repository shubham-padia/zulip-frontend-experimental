// Offering to change the user's time zone to their computer's, as
// zulip/zulip's web/src/timerender.ts and navbar_alerts.ts
// (Apache-2.0).

import * as z from "zod/mini";

import {read_user_setting} from "../settings/settings_data.ts";
import type {AppState} from "../state/types.ts";

function clock_time(date: Date, time_zone: string): number {
    return Date.parse(date.toLocaleString("en-US", {timeZone: time_zone}));
}

// Zones whose clocks agree now count as the same, though they may
// differ in another season, to not bother the user.
export function are_time_zones_on_same_clock(a: string, b: string, now: Date): boolean {
    if (a === b) {
        return true;
    }
    try {
        return clock_time(now, a) === clock_time(now, b);
    } catch (error) {
        // The browser does not know one of the zones, or the user has
        // none.
        if (error instanceof RangeError) {
            return false;
        }
        throw error;
    }
}

// The computer's time zone, if the user should be offered it.
export function offered_time_zone(
    state: Pick<AppState, "settings_data" | "is_spectator">,
    now_ms: number,
): string | undefined {
    const time_zone = read_user_setting(state.settings_data, "timezone", z.string());
    if (
        state.is_spectator ||
        time_zone === undefined ||
        read_user_setting(state.settings_data, "web_suggest_update_timezone", z.boolean()) !== true
    ) {
        return undefined;
    }
    const browser_time_zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    return are_time_zones_on_same_clock(browser_time_zone, time_zone, new Date(now_ms))
        ? undefined
        : browser_time_zone;
}
