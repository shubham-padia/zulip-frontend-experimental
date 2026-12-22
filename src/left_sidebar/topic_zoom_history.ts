// Whether the left sidebar was zoomed in to a channel's topics, kept
// in each entry of the browser's history, so that going back or
// reloading brings that back too, as the show_more_topics of
// zulip/zulip's web/src/browser_history.ts (Apache-2.0).

import * as z from "zod/mini";

const entry_schema = z.object({zulip_zoomed_channel_id: z.nullable(z.number())});

// The channel zoomed in to at the current entry, null for none, or
// undefined for an entry that is new.
export function noted_zoomed_channel(): number | null | undefined {
    return entry_schema.safeParse(window.history.state).data?.zulip_zoomed_channel_id;
}

// Keeps whatever else the entry's state holds.
export function note_zoomed_channel(channel_id: number | undefined): void {
    const zoomed_channel_id = channel_id ?? null;
    if (noted_zoomed_channel() === zoomed_channel_id) {
        return;
    }
    const state: unknown = window.history.state;
    window.history.replaceState(
        {...(state instanceof Object && state), zulip_zoomed_channel_id: zoomed_channel_id},
        "",
    );
}
