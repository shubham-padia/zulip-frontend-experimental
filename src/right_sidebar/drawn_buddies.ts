// The users that the right sidebar's list shows for a view and search.

import type {Accessor} from "solid-js";
import {createEffect, createMemo} from "solid-js";

import type {Narrow} from "../narrow_url.ts";
import {open_popover} from "../popovers/popover_state.ts";
import {use_app} from "../state/app_context.ts";

import type {BuddyListData} from "./buddy_data.ts";
import {create_plain_buddy_state, get_buddy_list_data} from "./buddy_data.ts";

// The list as drawn, with the view and search it was drawn for.
type DrawnList = {narrow: Narrow | undefined; filter_text: string; data: BuddyListData};

// The list waits for the channel's subscribers, so that users do not
// jump between sections as they load. If they fail to load, the list
// shows everyone as others.
export function use_subscribers_status(
    channel_id: Accessor<number | undefined>,
): Accessor<"loading" | "loaded" | "failed"> {
    const {state, actions} = use_app();
    const status = createMemo(() => {
        const id = channel_id();
        return id === undefined ? "loaded" : (state.channel_subscribers[id]?.status ?? "loading");
    });
    createEffect(
        () => (status() === "loading" ? channel_id() : undefined),
        (id) => {
            if (id !== undefined) {
                void (async () => {
                    try {
                        await actions.load_channel_subscribers(id);
                    } catch {
                        // The list shows everyone, unsplit.
                    }
                })();
            }
        },
    );
    return status;
}

export function create_drawn_buddies(options: {
    narrow: Accessor<Narrow | undefined>;
    filter_text: Accessor<string>;
    channel_id: Accessor<number | undefined>;
    get_list: () => HTMLElement | undefined;
}): Accessor<BuddyListData> {
    const {state} = use_app();
    // As the web app's activity_ui.set_user_card_open: while a user
    // card opened from the list is open, the list keeps its rows and
    // their order, so that the card stays by its row. A new view or
    // search still redraws it.
    const is_user_card_open_from_list = (): boolean => {
        const popover = open_popover();
        return (
            popover?.kind === "user_card" &&
            popover.anchor instanceof HTMLElement &&
            options.get_list()?.contains(popover.anchor) === true
        );
    };
    const plain_state = create_plain_buddy_state(state, options.channel_id);
    const drawn = createMemo<DrawnList>((previous) => {
        const narrow = options.narrow();
        const text = options.filter_text();
        if (
            previous !== undefined &&
            // The route parses a new narrow when users or channels
            // change, so the narrows are compared by value.
            JSON.stringify(previous.narrow) === JSON.stringify(narrow) &&
            previous.filter_text === text &&
            is_user_card_open_from_list()
        ) {
            return previous;
        }
        return {narrow, filter_text: text, data: get_buddy_list_data(plain_state(), narrow, text)};
    });
    return () => drawn().data;
}
