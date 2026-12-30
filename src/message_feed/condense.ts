// Condensing and collapsing messages, adapted from zulip/zulip's
// web/src/condense.ts (Apache-2.0):
//
// - Condensing cuts off a message taller than about half the screen,
//   so that it does not distract, with a button to show all of it.
// - Collapsing reduces a message to a single bar, with a button to
//   show its content. It is the message's "collapsed" flag, which the
//   server keeps.
//
// The feed is virtualized, so rows come and go as the user scrolls.
// What a row needs to show the same way again lives here, by message
// id: the height of its content, the user's own choice to condense
// or show it, and whether it was unread when the feed first showed
// it.

import {createSignal, createStore} from "solid-js";
import * as z from "zod/mini";

import {report_failure} from "../hotkeys/report_failure.ts";
import {design_font_size_px} from "../layout/information_density.ts";
import {asked_to_log_in} from "../login/login_prompt.ts";
import {read_user_setting} from "../settings/settings_data.ts";
import type {AppContextValue} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

// How a message's content shows: in full, as it is short; cut off,
// with "Show more"; in full after the user showed more, with "Show
// less"; or collapsed to a bar.
export type MessageLength = "full" | "condensed" | "expanded" | "collapsed";

// The height past which a message is condensed, as Zulip's
// condense_and_collapse. A message that was unread when the feed
// showed it may fill most of the screen, so that the user can read it
// without a click. About 12em is the header and footer, and room to
// see the edges of the messages around it.
export function height_cutoff(options: {
    viewport_height: number;
    font_size: number;
    unread_when_shown: boolean;
}): number {
    const {viewport_height, font_size, unread_when_shown} = options;
    const minimum = 35 * font_size;
    if (unread_when_shown) {
        return Math.max(minimum, viewport_height - 12 * font_size);
    }
    return Math.max(minimum, 0.65 * viewport_height);
}

// As Zulip's condense_and_collapse: collapsing comes first, and the
// user's own choice applies only while the message is long. A long
// message is condensed unless the user showed all of it.
export function message_length(options: {
    collapsed: boolean;
    long: boolean;
    condensed: boolean | undefined;
}): MessageLength {
    if (options.collapsed) {
        return "collapsed";
    }
    if (!options.long) {
        return "full";
    }
    return options.condensed === false ? "expanded" : "condensed";
}

type CondenseStore = {
    // The full height of each shown message's content, in pixels.
    content_heights: Record<number, number>;
    // The user's own choice, by the "Show more" and "Show less"
    // buttons: true to condense, false to show in full.
    condensed: Record<number, boolean>;
    // The messages that were unread when the feed first showed them,
    // which get the higher cutoff. As in Zulip, this starts over in
    // each narrow, so that a message stays as it was while the user
    // reads it.
    unread_when_shown: Record<number, true>;
};

export type MessageCondense = {
    // How the message shows. Reactive.
    length: (message: Message) => MessageLength;
    // Watches the element that holds the message's content, at its
    // full height, until the returned function runs. The narrow is
    // the feed's, by its key.
    observe: (element: Element, message: Message, narrow: string) => () => void;
    // "Show more": uncollapses or shows the message in full.
    expand: (message: Message) => void;
    // The user opened or closed a quote in the message, which shows
    // in full then, however long that makes it.
    toggle_quote: (message: Message, line: Element) => void;
    // "Show less".
    condense: (message: Message) => void;
    // The multi-way toggle of "-" and the message actions menu.
    toggle_collapse: (message: Message) => void;
    // Calls the listener whenever the user changes how a message
    // shows, until the returned function runs.
    on_user_change: (listener: UserChangeListener) => () => void;
};

// The feed keeps `still`, such as the line of a quote, where it is on
// the screen. Without it, the message shows from its top.
type UserChangeListener = (message_id: number, still?: Element) => void;

// The viewport height, which the cutoffs follow.
function window_height(): number {
    return typeof window === "undefined" ? 0 : window.innerHeight;
}

export function create_message_condense(
    app: Pick<AppContextValue, "state" | "actions">,
): MessageCondense {
    const {state, actions} = app;
    const [store, set_store] = createStore<CondenseStore>({
        content_heights: {},
        condensed: {},
        unread_when_shown: {},
    });
    const [viewport_height, set_viewport_height] = createSignal(window_height());
    let current_narrow: string | undefined;
    const user_change_listeners = new Set<UserChangeListener>();

    function notify_user_change(message_id: number, still?: Element): void {
        for (const listener of user_change_listeners) {
            listener(message_id, still);
        }
    }

    function update(change: (draft: CondenseStore) => void): void {
        set_store((draft) => {
            change(draft);
        });
    }

    // One observer for every row: its callback only records heights,
    // which the rows then read, so it never measures the layout
    // itself. The heights apply at the next frame: a row that changes
    // its size inside the callback, by condensing, would change the
    // layout the browser is still reporting, which it reports as a
    // "ResizeObserver loop" error.
    const elements = new Map<Element, number>();
    const pending_heights = new Map<number, number>();
    let frame: number | undefined;
    let may_have_resized = false;
    let resized_height: number | undefined;
    function apply_heights(): void {
        frame = undefined;
        if (resized_height !== undefined) {
            set_viewport_height(resized_height);
            resized_height = undefined;
        }
        update((draft) => {
            for (const [message_id, height] of pending_heights) {
                draft.content_heights[message_id] = height;
            }
        });
        pending_heights.clear();
    }
    const observer =
        typeof ResizeObserver === "undefined"
            ? undefined
            : new ResizeObserver((entries) => {
                  for (const entry of entries) {
                      const message_id = elements.get(entry.target);
                      if (message_id !== undefined) {
                          pending_heights.set(message_id, entry.contentRect.height);
                      }
                  }
                  if (may_have_resized) {
                      // The layout is up to date here. Asking for the
                      // height while the rows are drawn would make the
                      // browser lay out the page once more.
                      may_have_resized = false;
                      resized_height = window_height();
                  }
                  frame ??= requestAnimationFrame(apply_heights);
              });
    function on_resize(): void {
        set_viewport_height(window_height());
    }

    function is_long(message_id: number): boolean {
        const height = store.content_heights[message_id];
        return (
            height !== undefined &&
            height >
                height_cutoff({
                    viewport_height: viewport_height(),
                    font_size: design_font_size_px(
                        read_user_setting(state.settings_data, "web_font_size_px", z.number()),
                    ),
                    unread_when_shown: store.unread_when_shown[message_id] !== undefined,
                })
        );
    }

    function length(message: Message): MessageLength {
        return message_length({
            collapsed: message.is_collapsed,
            long: is_long(message.id),
            condensed: store.condensed[message.id],
        });
    }

    function set_collapsed(message: Message, collapsed: boolean): void {
        if (asked_to_log_in(state)) {
            return;
        }
        void report_failure(state, actions.set_collapsed(message.id, collapsed));
    }

    function set_condensed(message_id: number, condensed: boolean): void {
        update((draft) => {
            draft.condensed[message_id] = condensed;
        });
    }

    return {
        length,
        observe(element, message, narrow) {
            if (narrow !== current_narrow) {
                current_narrow = narrow;
                update((draft) => {
                    draft.unread_when_shown = {};
                });
            }
            if (state.unread_message_ids[message.id] !== undefined) {
                update((draft) => {
                    draft.unread_when_shown[message.id] = true;
                });
            }
            if (observer === undefined) {
                return () => undefined;
            }
            if (elements.size === 0) {
                window.addEventListener("resize", on_resize);
                // It may have changed while no row was observed.
                may_have_resized = true;
            }
            elements.set(element, message.id);
            observer.observe(element);
            return () => {
                observer.unobserve(element);
                elements.delete(element);
                if (elements.size === 0) {
                    window.removeEventListener("resize", on_resize);
                }
            };
        },
        expand(message) {
            if (message.is_collapsed) {
                notify_user_change(message.id);
                set_collapsed(message, false);
            } else if (length(message) === "condensed") {
                notify_user_change(message.id);
                set_condensed(message.id, false);
            }
        },
        toggle_quote(message, line) {
            // A message that is cut off keeps its size.
            if (length(message) === "condensed") {
                return;
            }
            notify_user_change(message.id, line);
            set_condensed(message.id, false);
        },
        condense(message) {
            if (length(message) === "expanded") {
                notify_user_change(message.id);
            }
            set_condensed(message.id, true);
        },
        // As Zulip's toggle_collapse: a message that shows "Show
        // more", collapsed or condensed, shows in full, except that a
        // long message shows condensed once uncollapsed. A message
        // shown in full collapses.
        toggle_collapse(message) {
            // As in Zulip, /me messages have no collapsed look.
            if (message.is_me_message || message.is_local_echo) {
                return;
            }
            notify_user_change(message.id);
            switch (length(message)) {
                case "collapsed":
                    if (is_long(message.id)) {
                        set_condensed(message.id, true);
                    }
                    set_collapsed(message, false);
                    break;
                case "condensed":
                    set_condensed(message.id, false);
                    break;
                case "full":
                case "expanded":
                    set_collapsed(message, true);
                    break;
            }
        },
        on_user_change(listener) {
            user_change_listeners.add(listener);
            return () => {
                user_change_listeners.delete(listener);
            };
        },
    };
}

const condense_by_state = new WeakMap<object, MessageCondense>();

// The session's condensing, shared by every feed, so that the user's
// choices last across narrows, as on Zulip's message objects.
export function message_condense(app: Pick<AppContextValue, "state" | "actions">): MessageCondense {
    let condense = condense_by_state.get(app.state);
    if (condense === undefined) {
        condense = create_message_condense(app);
        condense_by_state.set(app.state, condense);
    }
    return condense;
}
