// The views that the left sidebar lists, and which one is open.

import type {Accessor} from "solid-js";
import {createMemo} from "solid-js";

import {compose_drafts} from "../compose/compose_drafts.ts";
import {$t} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {shared_unread_counts} from "../state/unread_counts.ts";

import type {BuiltInView, SidebarView} from "./navigation_views.ts";
import {get_built_in_primary_condensed_views, get_sidebar_views} from "./navigation_views.ts";
import {sidebar_narrow_view} from "./sidebar_narrow.ts";

// The hashes of the views that are not narrows, as the web app's.
const view_hashes: [BuiltInView, string[]][] = [
    ["inbox", ["#inbox"]],
    ["recent", ["#recent", "#recent_topics"]],
    ["drafts", ["#drafts"]],
    ["scheduled", ["#scheduled"]],
    ["reminders", ["#reminders"]],
];

export type SidebarViews = {
    current_view: Accessor<BuiltInView | undefined>;
    views: Accessor<SidebarView[]>;
    // Whether some views are not pinned, for a button to show them.
    has_more_views: Accessor<boolean>;
    // Those that show while the section is collapsed.
    condensed_views: Accessor<SidebarView[]>;
    // On a phone, the views without a tab, the pinned ones first.
    phone_views: Accessor<SidebarView[]>;
};

// The views that a phone's tabs lead to.
const phone_tab_views = new Set<BuiltInView>(["inbox", "recent", "mentions"]);

export function create_sidebar_views(options: {
    // Undefined in a view that is not a narrow, which the location's
    // hash names.
    narrow: () => Narrow | undefined;
    hash: () => string;
    search_term: () => string;
    title_matches_search: (title: string) => boolean;
}): SidebarViews {
    const {state} = use_app();
    const url_context = make_narrow_url_context(state);
    const drafts = compose_drafts(state);
    const {counts} = shared_unread_counts(state);
    const current_view = createMemo((): BuiltInView | undefined => {
        const narrow = options.narrow();
        if (narrow === undefined) {
            for (const [view, hashes] of view_hashes) {
                if (hashes.includes(options.hash())) {
                    return view;
                }
            }
            return undefined;
        }
        return sidebar_narrow_view(narrow, state.current_user_id);
    });
    const all_views = createMemo((): SidebarView[] =>
        get_sidebar_views(state, {
            counts: counts(),
            draft_count: drafts.count(),
            url_context,
        }),
    );
    // The views section's rows: the pinned views, and the current
    // view even if it is not pinned. A search looks through every
    // view, and one that matches the heading finds them all.
    const views = createMemo((): SidebarView[] => {
        if (options.search_term() === "") {
            return all_views().filter((view) => view.is_pinned || view.id === current_view());
        }
        const matches_heading = options.title_matches_search($t({defaultMessage: "Views"}));
        return all_views().filter(
            (view) => matches_heading || options.title_matches_search(view.label),
        );
    });
    const has_more_views = (): boolean =>
        options.search_term() === "" && all_views().some((view) => !view.is_pinned);
    const condensed_views = createMemo((): SidebarView[] =>
        get_built_in_primary_condensed_views(all_views()),
    );
    const phone_views = createMemo((): SidebarView[] =>
        (options.search_term() === "" ? all_views() : views())
            .filter((view) => !phone_tab_views.has(view.id))
            .toSorted((view1, view2) => Number(view2.is_pinned) - Number(view1.is_pinned)),
    );
    return {current_view, views, has_more_views, condensed_views, phone_views};
}
