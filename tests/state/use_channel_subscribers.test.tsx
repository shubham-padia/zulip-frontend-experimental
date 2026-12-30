import {createSignal, flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import {use_channel_subscribers} from "../../src/state/use_channel_subscribers.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
});

it("loads the subscribers again when a new event queue emptied them", () => {
    const [channel_ids, set_channel_ids] = createSignal<readonly number[]>([]);
    rendered = render_with_app(() => {
        use_channel_subscribers(channel_ids);
        return undefined;
    });
    const {actions, update} = rendered;
    expect(actions.calls).toEqual([]);
    set_channel_ids([9]);
    flush();
    expect(actions.calls).toEqual([["load_channel_subscribers", 9]]);

    update((draft) => {
        draft.channel_subscribers[9] = {status: "loaded", subscribed: {8: true}};
    });
    actions.calls.length = 0;
    update((draft) => {
        draft.channel_subscribers = {};
    });
    expect(actions.calls).toEqual([["load_channel_subscribers", 9]]);
});

it("leaves lists that fail to load to those who retry them", () => {
    const [channel_ids, set_channel_ids] = createSignal<readonly number[]>([9, 10]);
    rendered = render_with_app(() => {
        use_channel_subscribers(channel_ids);
        return undefined;
    });
    const {actions, update} = rendered;
    actions.calls.length = 0;
    for (const status of ["loading", "failed", "loading", "failed"] as const) {
        update((draft) => {
            draft.channel_subscribers[9] = {status, subscribed: {}};
        });
    }
    expect(actions.calls).toEqual([]);
    set_channel_ids([9, 10, 11]);
    flush();
    expect(actions.calls).toEqual([["load_channel_subscribers", 11]]);
});
