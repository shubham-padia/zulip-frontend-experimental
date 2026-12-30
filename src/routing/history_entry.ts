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

// The screens of a phone that lie over the view, each under a tab.
export type PhoneScreen = "channels" | "you";

const phone_screen_schema = z.object({
    zulip_phone_screen: z.object({name: z.enum(["channels", "you"]), over: z.string()}),
});

// The screen that a phone showed over the view when the user left the
// entry. The entry names the view, in case a new entry starts with the
// state of the one before.
export function history_entry_phone_screen(): PhoneScreen | undefined {
    const parsed = phone_screen_schema.safeParse(window.history.state);
    return parsed.success && parsed.data.zulip_phone_screen.over === window.location.hash
        ? parsed.data.zulip_phone_screen.name
        : undefined;
}

export function set_history_entry_phone_screen(name: PhoneScreen | undefined): void {
    if (history_entry_phone_screen() !== name) {
        update_history_entry({
            zulip_phone_screen: name === undefined ? undefined : {name, over: window.location.hash},
        });
    }
}

// Keeps whatever else the entry's state holds.
export function update_history_entry(fields: Record<string, unknown>): void {
    const state: unknown = window.history.state;
    window.history.replaceState({...(state instanceof Object && state), ...fields}, "");
}

const position_schema = z.object({
    zulip_history_depth: z.number(),
    zulip_depth_of_view_before: z.optional(z.number()),
});

// Where an entry is among this app's own.
export type EntryPosition = {
    depth: number;
    // Undefined when no view of this app came before.
    depth_of_view_before: number | undefined;
};

export function entry_position(state: unknown): EntryPosition | undefined {
    const parsed = position_schema.safeParse(state);
    return parsed.success
        ? {
              depth: parsed.data.zulip_history_depth,
              depth_of_view_before: parsed.data.zulip_depth_of_view_before,
          }
        : undefined;
}

export function mark_entry({depth, depth_of_view_before}: EntryPosition): void {
    update_history_entry({
        zulip_history_depth: depth,
        ...(depth_of_view_before !== undefined && {
            zulip_depth_of_view_before: depth_of_view_before,
        }),
    });
}

// Gives the current entry another hash. It keeps its place, unlike with
// location.replace alone, whose entry looks new.
export function replace_hash(hash: string): void {
    const position = entry_position(window.history.state);
    window.location.replace(hash);
    if (position !== undefined) {
        mark_entry(position);
    }
}
