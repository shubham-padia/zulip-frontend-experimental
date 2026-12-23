// Zooming the left sidebar in to all the topics of a channel, as
// zulip/zulip's topic_list.ts zoom_in and stream_list.ts (Apache-2.0).

import {createEffect, createMemo, createSignal, flush, untrack} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import type {Narrow} from "../narrow_url.ts";
import {
    history_entry_shows_all_topics,
    set_history_entry_shows_all_topics,
} from "../routing/history_entry.ts";
import {open_narrow} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";
import type {Channel} from "../state/types.ts";

import type {TopicStateFilter} from "./topic_list_data.ts";

export type ChannelZoom = {
    channel: () => Channel | undefined;
    // The filters of the list of topics.
    search_text: () => string;
    set_search_text: (text: string) => void;
    state_filter: () => TopicStateFilter | undefined;
    set_state_filter: (filter: TopicStateFilter | undefined) => void;
    zoom_in: (channel_id: number) => void;
    zoom_out: () => void;
};

export function create_channel_zoom(options: {
    narrow: () => Narrow | undefined;
    current_channel_id: () => number | undefined;
    // Called when going back to a view zooms in again.
    on_return: () => void;
    focus_filter: () => void;
    focus_channel: (channel_id: number) => void;
    place_glide: () => void;
}): ChannelZoom {
    const {state} = use_app();
    // The channel whose topics the sidebar is zoomed in to, as Zulip's
    // "Show all topics", and the zoomed-in list's filter.
    const [zoomed_id, set_zoomed_id] = createSignal<number | undefined>(undefined);
    const [search_text, set_search_text] = createSignal("");
    const [state_filter, set_state_filter] = createSignal<TopicStateFilter | undefined>(undefined);

    const channel = createMemo((): Channel | undefined => {
        const channel_id = zoomed_id();
        return channel_id === undefined ? undefined : state.channels[channel_id];
    });

    // As in Zulip, going to another channel, or out of the channels,
    // zooms out; going to another topic of the channel does not. Going
    // back to where the sidebar was zoomed in zooms in again.
    createEffect(
        () => ({channel_id: options.current_channel_id(), narrow: options.narrow()}),
        ({channel_id}) => {
            if (channel_id !== undefined && channel_id === untrack(zoomed_id)) {
                set_history_entry_shows_all_topics(true);
                return;
            }
            const zooms_in = channel_id !== undefined && history_entry_shows_all_topics();
            if (zooms_in) {
                options.on_return();
                set_search_text("");
                set_state_filter(undefined);
            }
            set_zoomed_id(zooms_in ? channel_id : undefined);
        },
    );

    // Zooms in to a channel's topics, going to the channel first if
    // it is not the current one.
    function zoom_in(channel_id: number): void {
        if (channel_id !== options.current_channel_id()) {
            open_narrow(state, {kind: "channel", channel_id});
        }
        set_search_text("");
        set_state_filter(undefined);
        set_zoomed_id(channel_id);
        set_history_entry_shows_all_topics(true);
        // As in Zulip, the topic filter takes focus.
        requestAnimationFrame(() => {
            options.focus_filter();
            options.place_glide();
        });
    }

    function zoom_out(): void {
        const channel_id = zoomed_id();
        // What had the focus in the zoomed-in sidebar goes away, so the
        // focus moves to the channel in the list.
        const moves_focus =
            document.activeElement?.closest(".left-sidebar-topics-zoomed") instanceof Element;
        set_zoomed_id(undefined);
        set_history_entry_shows_all_topics(false);
        set_search_text("");
        set_state_filter(undefined);
        if (moves_focus && channel_id !== undefined) {
            flush();
            options.focus_channel(channel_id);
        }
        requestAnimationFrame(() => {
            options.place_glide();
        });
    }

    // Esc, when nothing before it in Zulip's order takes it, goes back
    // to the channels.
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.app,
        run() {
            if (channel() === undefined) {
                return false;
            }
            zoom_out();
            return true;
        },
    });

    return {
        channel,
        search_text,
        set_search_text,
        state_filter,
        set_state_filter,
        zoom_in,
        zoom_out,
    };
}
