// Loads the subscribers of channels for a component that reads them
// from the state.

import {createEffect} from "solid-js";

import {use_app} from "./app_context.ts";

// The component shows what it can without a list that fails to load,
// which its status in the state tells. Lists already loaded are not
// asked for again, until a new event queue empties them.
export function use_channel_subscribers(channel_ids: () => readonly number[]): void {
    const {state, actions} = use_app();

    async function load(channel_id: number): Promise<void> {
        try {
            await actions.load_channel_subscribers(channel_id);
        } catch {
            // The status says so.
        }
    }

    createEffect(
        () =>
            channel_ids().map((channel_id) => ({
                channel_id,
                is_known: state.channel_subscribers[channel_id] !== undefined,
            })),
        (channels) => {
            for (const {channel_id} of channels) {
                void load(channel_id);
            }
        },
    );
}
