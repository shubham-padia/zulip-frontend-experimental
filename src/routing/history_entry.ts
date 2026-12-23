// The state of the browser's current history entry, which several
// parts of the app keep their own fields in, to restore them when the
// user goes back or forward to the entry, or reloads the page.

import * as z from "zod/mini";

const all_topics_schema = z.object({zulip_shows_all_topics: z.boolean()});

// Whether the left sidebar showed all of the channel's topics when
// the user left the entry, as the show_more_topics of Zulip's
// browser_history.ts.
export function history_entry_shows_all_topics(): boolean {
    const parsed = all_topics_schema.safeParse(window.history.state);
    return parsed.success && parsed.data.zulip_shows_all_topics;
}

export function set_history_entry_shows_all_topics(shows_all_topics: boolean): void {
    if (history_entry_shows_all_topics() !== shows_all_topics) {
        update_history_entry({zulip_shows_all_topics: shows_all_topics});
    }
}

const channels_list_schema = z.object({zulip_channels_list_over: z.string()});

// Whether a phone showed the list of channels over the view when the
// user left the entry. The entry names the view, in case a new entry
// starts with the state of the one before.
export function history_entry_shows_channels_list(): boolean {
    const parsed = channels_list_schema.safeParse(window.history.state);
    return parsed.success && parsed.data.zulip_channels_list_over === window.location.hash;
}

export function set_history_entry_shows_channels_list(shows_list: boolean): void {
    if (history_entry_shows_channels_list() !== shows_list) {
        update_history_entry({
            zulip_channels_list_over: shows_list ? window.location.hash : undefined,
        });
    }
}

// Keeps whatever else the entry's state holds.
export function update_history_entry(fields: Record<string, unknown>): void {
    const state: unknown = window.history.state;
    window.history.replaceState({...(state instanceof Object && state), ...fields}, "");
}
