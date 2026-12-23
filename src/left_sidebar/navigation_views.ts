// The left sidebar's built-in views, and which of them the user
// pinned, as zulip/zulip's navigation_views.ts and
// left_sidebar_navigation_area.ts (Apache-2.0).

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
// and whether the condensed views show it before the others, as the
// web app's built_in_views_meta_data.
const built_in_views: Record<
    BuiltInView,
    {fragment: string; prioritize_in_condensed_view: boolean}
> = {
    inbox: {fragment: "inbox", prioritize_in_condensed_view: true},
    recent: {fragment: "recent", prioritize_in_condensed_view: true},
    combined_feed: {fragment: "feed", prioritize_in_condensed_view: true},
    mentions: {fragment: "narrow/is/mentioned", prioritize_in_condensed_view: true},
    my_reactions: {
        fragment: "narrow/has/reaction/sender/me",
        prioritize_in_condensed_view: false,
    },
    starred: {fragment: "narrow/is/starred", prioritize_in_condensed_view: true},
    drafts: {fragment: "drafts", prioritize_in_condensed_view: false},
    scheduled: {fragment: "scheduled", prioritize_in_condensed_view: false},
    reminders: {fragment: "reminders", prioritize_in_condensed_view: false},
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
    return built_in_views[view].fragment;
}

// Whether the server keeps which views are pinned.
export function navigation_views_supported(state: AppState): boolean {
    return state.realm.zulip_feature_level >= navigation_views_feature_level;
}

// A built-in view the user did not configure is pinned.
export function is_view_pinned(state: AppState, view: BuiltInView): boolean {
    return state.navigation_views[view_fragment(view)]?.is_pinned ?? true;
}

// The views of what anyone may read.
const spectator_views = new Set<BuiltInView>(["recent", "combined_feed"]);

export type SidebarView = {
    id: BuiltInView;
    href: string;
    label: string;
    icon: (icon_props: {class: string}) => JSX.Element;
    count: number;
    // A quiet count is a number of items, not of unread messages.
    quiet: boolean;
    // What the view's tooltip says under its name.
    notes: string[];
    is_pinned: boolean;
};

// The views the sidebar can show, with their counts. As in Zulip, the
// scheduled messages and the reminders show only while there are
// some, and the home view shows the combined unread count, unless
// the user hid it. The home view comes first. Spectators see only the
// views of what anyone may read.
export function get_sidebar_views(
    state: AppState,
    options: {counts: UnreadCounts; draft_count: number; url_context: NarrowTermContext},
): SidebarView[] {
    const views: Omit<SidebarView, "is_pinned" | "notes">[] = [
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
        .filter((view) => !state.is_spectator || spectator_views.has(view.id))
        .toSorted((view1, view2) => Number(view2.id === home) - Number(view1.id === home))
        .map((view) => ({
            ...view,
            count:
                view.id === home && show_home_count
                    ? combined_feed_unread_count(options.counts)
                    : view.count,
            notes: view_notes(state, view.id, options),
            is_pinned: is_view_pinned(state, view.id),
        }));
}

// As the web app's left_sidebar_tooltips.ts: how many messages the
// view holds, also where the user hid the number in the sidebar.
function view_notes(
    state: AppState,
    view: BuiltInView,
    options: {counts: UnreadCounts; draft_count: number},
): string[] {
    if (state.is_spectator) {
        return [];
    }
    if (view === home_view(state)) {
        return [
            $t(
                {
                    defaultMessage:
                        "You have {display_count, plural, =0 {no unread messages} one {# unread message} other {# unread messages}}.",
                },
                {display_count: combined_feed_unread_count(options.counts)},
            ),
            $t({defaultMessage: "This is your home view."}),
        ];
    }
    switch (view) {
        case "mentions":
            return [
                $t(
                    {
                        defaultMessage:
                            "You have {display_count, plural, =0 {no unread mentions} one {# unread mention} other {# unread mentions}}.",
                    },
                    {display_count: state.unread_mention_count},
                ),
            ];
        case "starred":
            return [
                $t(
                    {
                        defaultMessage:
                            "You have {display_count, plural, =0 {no starred messages} one {# starred message} other {# starred messages}}.",
                    },
                    {display_count: state.starred_message_count},
                ),
            ];
        case "drafts":
            return [
                $t(
                    {
                        defaultMessage:
                            "You have {display_count, plural, =0 {no drafts} one {# draft} other {# drafts}}.",
                    },
                    {display_count: options.draft_count},
                ),
            ];
        case "scheduled":
            return [
                $t(
                    {
                        defaultMessage:
                            "You have {display_count, plural, =0 {no scheduled messages} one {# scheduled message} other {# scheduled messages}}.",
                    },
                    {display_count: Object.keys(state.scheduled_messages).length},
                ),
            ];
        default:
            return [];
    }
}

// The keyboard shortcut that opens a view, as a tooltip lists its
// keys.
export function view_hotkey(view: BuiltInView): string[] {
    switch (view) {
        case "inbox":
            return ["Shift", "I"];
        case "recent":
            return ["T"];
        case "combined_feed":
            return ["A"];
        case "mentions":
            return ["Ctrl", "@"];
        case "starred":
            return ["*"];
        case "drafts":
            return ["D"];
        default:
            return [];
    }
}

// The views that the sidebar always lists. The other pinned ones wait
// behind "More views".
const leading_views = new Set<BuiltInView>(["inbox", "recent", "combined_feed", "mentions"]);

// The views that "More views" shows and "Fewer views" hides, or none if
// it would hide only one, whose place it would take.
export function foldable_views(views: SidebarView[]): SidebarView[] {
    const foldable = views.filter((view) => !leading_views.has(view.id));
    return foldable.length > 1 ? foldable : [];
}

// The views that the collapsed views section shows as icons beside
// its title, as the web app's get_built_in_primary_condensed_views:
// the first five, the prioritized ones first. Unpinned views are in
// the "Other views" menu instead.
export function primary_condensed_views(views: SidebarView[]): SidebarView[] {
    const score = (view: SidebarView): number =>
        built_in_views[view.id].prioritize_in_condensed_view ? 1 : 0;
    return views
        .filter((view) => view.is_pinned)
        .toSorted((view1, view2) => score(view2) - score(view1))
        .slice(0, 5);
}

// The views of the menu beside the collapsed views section's icons:
// the others, as the web app's get_built_in_popover_condensed_views.
export function popover_condensed_views(views: SidebarView[]): SidebarView[] {
    const primary = new Set(primary_condensed_views(views).map((view) => view.id));
    return views.filter((view) => !primary.has(view.id));
}
