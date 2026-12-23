// Shows a change before the server confirms it, and undoes it if the
// request fails.

import type {ServerEvent} from "../api/server_events.ts";

import type {ActionContext} from "./action_types.ts";
import {apply_events} from "./events.ts";
import type {AppState} from "./types.ts";

export type Echo = {
    // Applies change, and undo if the request fails.
    with_echo: (
        change: (draft: AppState) => void,
        undo: (draft: AppState) => void,
        request: () => Promise<void>,
    ) => Promise<void>;
    // As with_echo, for a change that events describe.
    echo_events: (
        events: ServerEvent[],
        undo_events: ServerEvent[],
        request: () => Promise<void>,
    ) => Promise<void>;
};

export function create_echo(
    context: ActionContext,
    refresh_narrow: (key: string) => Promise<void>,
): Echo {
    const {update, signal} = context;

    // Shows a change before the server confirms it, and undoes it if
    // the request fails.
    async function with_echo(
        change: (draft: AppState) => void,
        undo: (draft: AppState) => void,
        request: () => Promise<void>,
    ): Promise<void> {
        update(change);
        try {
            await request();
        } catch (error) {
            if (!signal.aborted) {
                update(undo);
            }
            throw error;
        }
    }

    // As with_echo, for a change that events describe. What the
    // change leaves for the server to tell, such as the messages of a
    // topic no longer muted, is fetched once the server has it too.
    async function echo_events(
        events: ServerEvent[],
        undo_events: ServerEvent[],
        request: () => Promise<void>,
    ): Promise<void> {
        const stale_narrow_keys = new Set<string>();
        const apply =
            (changes: ServerEvent[]) =>
            (draft: AppState): void => {
                for (const key of apply_events(draft, changes).stale_narrow_keys) {
                    stale_narrow_keys.add(key);
                }
            };
        try {
            await with_echo(apply(events), apply(undo_events), request);
        } finally {
            for (const key of stale_narrow_keys) {
                void refresh_narrow(key);
            }
        }
    }

    return {
        with_echo,
        echo_events,
    };
}
