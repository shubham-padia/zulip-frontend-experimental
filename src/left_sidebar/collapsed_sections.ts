// Which sections of the left sidebar are collapsed, across reloads,
// and which show their muted and inactive channels, as zulip/zulip's
// web/src/stream_list.ts, pm_list.ts and
// left_sidebar_navigation_area.ts (Apache-2.0).

import {createEffect, createMemo, createSignal, untrack} from "solid-js";
import * as z from "zod/mini";

import type {AppState} from "../state/types.ts";
import {load_saved, save} from "../storage/local_storage.ts";

import type {ChannelSection} from "./channel_sort.ts";

export const COLLAPSED_SECTIONS_KEY = "zulip_new_frontend.collapsed_sidebar_sections";

// The ids of the collapsed sections: "views", "dms" and those of
// channel sections.
export function load_collapsed_sections(): ReadonlySet<string> {
    return new Set(load_saved(COLLAPSED_SECTIONS_KEY, z.array(z.string())));
}

type SectionsState = Pick<AppState, "channel_folders" | "user_settings" | "is_spectator">;

function active_folder_ids(state: SectionsState): string[] {
    return Object.values(state.channel_folders)
        .filter((folder) => !folder.is_archived)
        .map((folder) => String(folder.id));
}

// Leaves out the sections of folders that are gone.
function save_collapsed_sections(collapsed: ReadonlySet<string>, state: SectionsState): void {
    const known_ids = new Set(["views", "dms", "pinned", "normal", ...active_folder_ids(state)]);
    save(
        COLLAPSED_SECTIONS_KEY,
        [...collapsed].filter((id) => known_ids.has(id)),
    );
}

// Which sections stay collapsed when the user starts or stops showing
// channel folders: folders start as the other channels were, and the
// other channels are shown if any folder was.
function collapsed_after_folders_setting(
    collapsed: ReadonlySet<string>,
    show_folders: boolean,
    folder_ids: readonly string[],
): ReadonlySet<string> {
    const next = new Set(collapsed);
    if (!show_folders) {
        if (folder_ids.some((id) => !collapsed.has(id))) {
            next.delete("normal");
        }
        return next;
    }
    for (const id of folder_ids) {
        if (collapsed.has("normal")) {
            next.add(id);
        } else {
            next.delete(id);
        }
    }
    return next;
}

export type CollapsedSections = {
    is_collapsed: (id: string) => boolean;
    toggle: (id: string) => void;
    // Every section, for "Expand all sections" and "Collapse all
    // sections".
    set_all: (collapsed: boolean) => void;
    shows_hidden_channels: (id: string) => boolean;
    toggle_hidden_channels: (id: string) => void;
};

export function create_collapsed_sections(
    state: SectionsState,
    options: {
        channel_sections: () => ChannelSection[];
        is_searching: () => boolean;
    },
): CollapsedSections {
    const {channel_sections, is_searching} = options;
    // Sections with only muted or inactive channels have nothing to
    // see at first, so they start collapsed. Not while searching,
    // which may hide the others for a moment.
    const sections_without_shown_channels = createMemo<ReadonlySet<string>>(
        (previous) =>
            is_searching() && previous !== undefined
                ? previous
                : new Set(
                      channel_sections()
                          .filter((section) => section.channels.length === 0)
                          .map((section) => section.id),
                  ),
        {equals: (a, b) => a.size === b.size && a.isSubsetOf(b)},
    );
    const [collapsed, set_collapsed] = createSignal<ReadonlySet<string>>(
        load_collapsed_sections().union(untrack(sections_without_shown_channels)),
    );
    const [showing_hidden, set_showing_hidden] = createSignal<ReadonlySet<string>>(new Set());

    createEffect(collapsed, (ids) => {
        untrack(() => {
            save_collapsed_sections(ids, state);
        });
    });

    createEffect(sections_without_shown_channels, (current, previous) => {
        const added = previous === undefined ? current : current.difference(previous);
        if (added.size > 0) {
            set_collapsed((ids) => ids.union(added));
        }
    });

    createEffect(
        () => state.user_settings.web_left_sidebar_show_channel_folders,
        (show_folders, previous) => {
            if (previous !== undefined && previous !== show_folders) {
                const folder_ids = untrack(() => active_folder_ids(state));
                set_collapsed((ids) =>
                    collapsed_after_folders_setting(ids, show_folders, folder_ids),
                );
            }
        },
    );

    // An opened section shows something.
    function show_hidden_channels_of(ids: Iterable<string>): void {
        const without_shown = untrack(sections_without_shown_channels);
        set_showing_hidden((current) => current.union(without_shown.intersection(new Set(ids))));
    }

    return {
        is_collapsed: (id) => collapsed().has(id),
        toggle(id) {
            if (untrack(collapsed).has(id)) {
                show_hidden_channels_of([id]);
            }
            set_collapsed((ids) => ids.symmetricDifference(new Set([id])));
        },
        set_all(value) {
            if (value) {
                const ids = untrack(channel_sections).map((section) => section.id);
                set_collapsed(new Set(["views", "dms", ...ids]));
            } else {
                show_hidden_channels_of(untrack(collapsed));
                set_collapsed(new Set<string>());
            }
        },
        shows_hidden_channels: (id) => showing_hidden().has(id),
        toggle_hidden_channels(id) {
            set_showing_hidden((current) => current.symmetricDifference(new Set([id])));
        },
    };
}
