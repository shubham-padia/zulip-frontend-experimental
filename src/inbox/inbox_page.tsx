import "./inbox.css";

import type {JSX} from "@solidjs/web";

import {toggle_focused_topic_mute} from "../hotkeys/toggle_topic_mute.ts";
import {use_app} from "../state/app_context.ts";
import {handle_view_keydown} from "../views/grid_navigation.ts";
import {use_view_reply_target} from "../views/reply_target.ts";
import {use_view_position} from "../views/view_position.ts";
import {use_view_arrow_focus, use_view_tab_focus} from "../views/view_tab_focus.ts";
import {go_to_focused_channel_topics} from "../views/views_util.ts";

// The page of Inbox, and of its view of one channel, with their
// keyboard navigation.
export function InboxPage(props: {
    children: JSX.Element;
    // What the view's search holds.
    search: string;
    // For the view of one channel.
    channel_id?: number;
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

    // With nothing focused, as when the view opens, the arrow keys
    // and Tab start at the first row.
    use_view_tab_focus(() => view, "stay");
    // As the web app, skip the headers to the first conversation.
    use_view_arrow_focus(() => view, ".inbox-row");
    const position = use_view_position({
        state,
        name: () => (props.channel_id === undefined ? "inbox" : `channel:${props.channel_id}`),
        search: () => props.search,
        view: () => view,
    });
    use_view_reply_target(state, () => view);

    return (
        <div
            ref={(element) => {
                view = element;
            }}
            class="view-page inbox-view"
            data-lazy-scroller=""
            onKeyDown={on_keydown}
        >
            <div class="view-page-content">{props.children}</div>
        </div>
    );
}
