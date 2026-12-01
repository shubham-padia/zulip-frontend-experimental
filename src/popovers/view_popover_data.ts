// What the menus of the left sidebar's views hold, as zulip/zulip's
// left_sidebar_navigation_area_popovers.ts and the templates in
// templates/popovers/left_sidebar/ (Apache-2.0).

import type {AppState, MarkAllAsReadScope, WebHomeView} from "../state/types.ts";
import {get_unread_counts} from "../state/unread_counts.ts";

import type {SidebarMenuView} from "./popover_state.ts";

// The menu of a left sidebar view, if it has one. The drafts' menu
// has items only while there are drafts.
export function sidebar_menu_view(view: string, draft_count: number): SidebarMenuView | undefined {
    switch (view) {
        case "inbox":
        case "recent":
        case "combined_feed":
        case "starred":
            return view;
        case "drafts":
            return draft_count > 0 ? view : undefined;
    }
    return undefined;
}

export type ViewMenuItem =
    | "mark_all_as_read"
    | "hide_unread_count"
    | "show_unread_count"
    | "make_home_view"
    | "unstar_all"
    | "hide_starred_count"
    | "show_starred_count"
    | "delete_all_drafts";

// The views the user may pick as their home view, by their setting.
export const home_view_of: Partial<Record<SidebarMenuView, WebHomeView>> = {
    inbox: "inbox",
    recent: "recent_topics",
    combined_feed: "all_messages",
};

// The unread messages that each scope of "Mark messages as read"
// marks, as the web app's unread.get_counts: every unread message,
// those that are not in the home view (in muted channels and topics),
// and those in channels' topics that the user does not follow.
export function mark_all_as_read_counts(state: AppState): Record<MarkAllAsReadScope, number> {
    const counts = get_unread_counts(state);
    const all = Object.keys(state.unread_message_ids).length;
    return {
        all_messages: all,
        muted_topics: Math.max(0, all - counts.combined_feed),
        topics_not_followed: Math.max(0, all - counts.followed_topics - counts.direct_messages),
    };
}

// A view's items, in the web app's order. The drafts' menu has no
// items, and so does not open, without drafts.
export function view_menu_items(
    state: AppState,
    view: SidebarMenuView,
    draft_count: number,
): ViewMenuItem[] {
    const items: ViewMenuItem[] = [];
    switch (view) {
        case "starred":
            if (state.starred_message_count > 0) {
                items.push("unstar_all");
            }
            items.push(
                state.user_settings.starred_message_counts
                    ? "hide_starred_count"
                    : "show_starred_count",
            );
            return items;
        case "drafts":
            if (draft_count > 0) {
                items.push("delete_all_drafts");
            }
            return items;
    }
    if (state.user_settings.web_home_view !== home_view_of[view]) {
        return ["make_home_view"];
    }
    if (Object.keys(state.unread_message_ids).length > 0) {
        items.push("mark_all_as_read");
    }
    items.push(
        state.user_settings.web_left_sidebar_unreads_count_summary
            ? "hide_unread_count"
            : "show_unread_count",
    );
    return items;
}
