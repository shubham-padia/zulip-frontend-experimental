import "./inbox.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, flush, untrack} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {toggle_focused_topic_mute} from "../hotkeys/toggle_topic_mute.ts";
import {close_beside_inbox, open_beside_inbox} from "../routing/beside_inbox.ts";
import {use_app} from "../state/app_context.ts";
import {focus_row, handle_view_keydown, navigable_rows} from "../views/grid_navigation.ts";
import {use_view_reply_target} from "../views/reply_target.ts";
import {use_view_position} from "../views/view_position.ts";
import {use_view_arrow_focus, use_view_tab_focus} from "../views/view_tab_focus.ts";
import {go_to_focused_channel_topics} from "../views/views_util.ts";

// What the keys do with nothing focused, which with a conversation open
// are the conversation's.
function ListFocus(props: {view: () => HTMLElement | undefined}): JSX.Element {
    const {state} = use_app();
    const view = untrack(() => props.view);
    // As when the view opens, the arrow keys and Tab start at the first
    // row.
    use_view_tab_focus(view, "stay");
    // As the web app, skip the headers to the first conversation, and
    // go to the filter when there is none.
    use_view_arrow_focus(view, ".inbox-row", ".topics-filter-button");
    use_view_reply_target(state, view);
    return null;
}

// The page of Inbox, and of its view of one channel, with their
// keyboard navigation.
export function InboxPage(props: {
    children: JSX.Element;
    // What the view's search holds.
    search: string;
    // For the view of one channel.
    channel_id?: number;
    // Whether a click on a row opens the conversation beside the list,
    // and the key of the row whose conversation is open, if any.
    opens_beside?: boolean;
    has_open_conversation?: boolean;
    open_key?: string | undefined;
}): JSX.Element {
    const {state, actions} = use_app();
    let view: HTMLDivElement | undefined;

    function on_keydown(event: KeyboardEvent): void {
        // As in the web app, up from the first row goes to the filter.
        if (
            view === undefined ||
            handle_view_keydown(event, view, {
                up_to: ".topics-filter-button",
                last_row: position.last_row,
            })
        ) {
            return;
        }
        // In the view of one channel, Y focuses the search instead.
        if (props.channel_id === undefined && go_to_focused_channel_topics(event, state)) {
            return;
        }
        toggle_focused_topic_mute(event, state, actions);
    }

    const position = use_view_position({
        state,
        name: () => (props.channel_id === undefined ? "inbox" : `channel:${props.channel_id}`),
        search: () => props.search,
        view: () => view,
    });

    const open_row = (): HTMLElement | null | undefined => view?.querySelector(".inbox-row-open");

    function on_click(event: MouseEvent): void {
        const link =
            event.target instanceof Element
                ? event.target.closest<HTMLAnchorElement>(".inbox-row-link")
                : null;
        if (
            props.opens_beside !== true ||
            link === null ||
            event.defaultPrevented ||
            event.button !== 0 ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey
        ) {
            return;
        }
        event.preventDefault();
        // The keys are the conversation's now.
        link.blur();
        open_beside_inbox(link.hash);
    }

    // The keys that go through unread conversations may open one whose
    // row is out of sight.
    createEffect(
        () => props.open_key,
        (key) => {
            if (key !== undefined) {
                open_row()?.scrollIntoView({block: "nearest"});
            }
        },
    );

    // Escape goes from the conversation back to its row.
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.app,
        run() {
            if (
                view === undefined ||
                props.has_open_conversation !== true ||
                view.contains(document.activeElement)
            ) {
                return false;
            }
            const row = open_row() ?? position.last_row() ?? navigable_rows(view)[0];
            if (props.opens_beside !== true) {
                close_beside_inbox();
                flush();
            }
            if (row !== undefined) {
                focus_row(row);
            }
            return true;
        },
    });

    return (
        <div
            ref={(element) => {
                view = element;
            }}
            class="view-page inbox-view"
            data-lazy-scroller=""
            onKeyDown={on_keydown}
            onClick={on_click}
        >
            <Show when={props.has_open_conversation !== true}>
                <ListFocus view={() => view} />
            </Show>
            <div class="view-page-content">{props.children}</div>
        </div>
    );
}
