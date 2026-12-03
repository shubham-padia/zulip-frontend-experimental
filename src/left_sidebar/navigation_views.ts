// The left sidebar's built-in views, and which of them the user
// pinned, as zulip/zulip's navigation_views.ts (Apache-2.0).

import type {JSX} from "@solidjs/web";

import {navigation_views_feature_level} from "../api/navigation_views.ts";
import {$t} from "../i18n.ts";
import {
    AlarmClockIcon,
    AllMessagesIcon,
    AtSignIcon,
    CalendarDaysIcon,
    DraftsIcon,
    InboxIcon,
    RecentIcon,
    SmileIcon,
    StarIcon,
} from "../icons.tsx";
import type {NarrowTermContext} from "../narrow_terms.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import type {AppState, WebHomeView} from "../state/types.ts";
import type {UnreadCounts} from "../state/unread_counts.ts";
import {combined_feed_unread_count} from "../state/unread_counts.ts";

// The built-in views, in Zulip's order.
export type BuiltInView =
    | "inbox"
    | "recent"
    | "combined_feed"
    | "mentions"
    | "my_reactions"
    | "starred"
    | "drafts"
    | "scheduled"
    | "reminders";

// Each view's fragment, which names it to the navigation views API,
// as the web app's built_in_views_meta_data.
const fragments: Record<BuiltInView, string> = {
    inbox: "inbox",
    recent: "recent",
    combined_feed: "feed",
    mentions: "narrow/is/mentioned",
    my_reactions: "narrow/has/reaction/sender/me",
    starred: "narrow/is/starred",
    drafts: "drafts",
    scheduled: "scheduled",
    reminders: "reminders",
};

const home_views: Record<WebHomeView, BuiltInView> = {
    inbox: "inbox",
    recent_topics: "recent",
    all_messages: "combined_feed",
};

export function home_view(state: AppState): BuiltInView {
    return home_views[state.user_settings.web_home_view];
}

export function view_fragment(view: BuiltInView): string {
    return fragments[view];
}

// Whether the server keeps which views are pinned.
export function navigation_views_supported(state: AppState): boolean {
    return state.realm.zulip_feature_level >= navigation_views_feature_level;
}

// A built-in view the user did not configure is pinned.
export function is_view_pinned(state: AppState, view: BuiltInView): boolean {
    return state.navigation_views[view_fragment(view)]?.is_pinned ?? true;
}

export type SidebarView = {
    id: BuiltInView;
    href: string;
    label: string;
    icon: (icon_props: {class: string}) => JSX.Element;
    count: number;
    // A quiet count is a number of items, not of unread messages.
    quiet: boolean;
    is_pinned: boolean;
};

// The views the sidebar can show, with their counts. As in Zulip, the
// scheduled messages and the reminders show only while there are
// some, and the home view shows the combined unread count, unless
// the user hid it.
export function get_sidebar_views(
    state: AppState,
    options: {counts: UnreadCounts; draft_count: number; url_context: NarrowTermContext},
): SidebarView[] {
    const views: Omit<SidebarView, "is_pinned">[] = [
        {
            id: "inbox",
            href: "#inbox",
            label: $t({defaultMessage: "Inbox"}),
            icon: InboxIcon,
            count: 0,
            quiet: false,
        },
        {
            id: "recent",
            href: "#recent",
            label: $t({defaultMessage: "Recent conversations"}),
            icon: RecentIcon,
            count: 0,
            quiet: false,
        },
        {
            id: "combined_feed",
            href: narrow_to_hash({kind: "combined_feed"}, options.url_context),
            label: $t({defaultMessage: "Combined feed"}),
            icon: AllMessagesIcon,
            count: 0,
            quiet: false,
        },
        {
            id: "mentions",
            href: narrow_to_hash({kind: "mentions"}, options.url_context),
            label: $t({defaultMessage: "Mentions"}),
            icon: AtSignIcon,
            count: state.unread_mention_count,
            quiet: false,
        },
        {
            id: "my_reactions",
            href: narrow_to_hash({kind: "my_reactions"}, options.url_context),
            label: $t({defaultMessage: "Reactions"}),
            icon: SmileIcon,
            count: 0,
            quiet: false,
        },
        {
            id: "starred",
            href: narrow_to_hash({kind: "starred"}, options.url_context),
            label: $t({defaultMessage: "Starred messages"}),
            icon: StarIcon,
            count: state.user_settings.starred_message_counts ? state.starred_message_count : 0,
            quiet: true,
        },
        {
            id: "drafts",
            href: "#drafts",
            label: $t({defaultMessage: "Drafts"}),
            icon: DraftsIcon,
            count: options.draft_count,
            quiet: true,
        },
        {
            id: "scheduled",
            href: "#scheduled",
            label: $t({defaultMessage: "Scheduled messages"}),
            icon: CalendarDaysIcon,
            count: Object.keys(state.scheduled_messages).length,
            quiet: true,
        },
        {
            id: "reminders",
            href: "#reminders",
            label: $t({defaultMessage: "Reminders"}),
            icon: AlarmClockIcon,
            count: Object.keys(state.reminders).length,
            quiet: true,
        },
    ];
    const home = home_view(state);
    const show_home_count = state.user_settings.web_left_sidebar_unreads_count_summary;
    return views
        .filter((view) => (view.id !== "scheduled" && view.id !== "reminders") || view.count > 0)
        .map((view) => ({
            ...view,
            count:
                view.id === home && show_home_count
                    ? combined_feed_unread_count(options.counts)
                    : view.count,
            is_pinned: is_view_pinned(state, view.id),
        }));
}
