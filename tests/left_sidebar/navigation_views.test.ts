import {describe, expect, it} from "vitest";

import type {BuiltInView, SidebarView} from "../../src/left_sidebar/navigation_views.ts";
import {
    foldable_views,
    get_built_in_popover_condensed_views,
    get_built_in_primary_condensed_views,
    get_sidebar_views,
    home_view,
    is_view_pinned,
    navigation_views_supported,
    view_fragment,
    view_hotkey,
} from "../../src/left_sidebar/navigation_views.ts";
import {make_narrow_url_context} from "../../src/state/narrow_url_context.ts";
import type {AppState} from "../../src/state/types.ts";
import {get_counts} from "../../src/state/unread_counts.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_reminder, make_scheduled_message} from "../fixtures/example_message.ts";

function views(state: AppState, draft_count = 0): SidebarView[] {
    return get_sidebar_views(state, {
        counts: get_counts(state),
        draft_count,
        url_context: make_narrow_url_context(state),
    });
}

function view(state: AppState, id: BuiltInView, draft_count = 0): SidebarView {
    return views(state, draft_count).find((each) => each.id === id)!;
}

const ids = (state: AppState): string[] => views(state).map((each) => each.id);

describe("get_sidebar_views", () => {
    it("lists Zulip's views in its order, the home view first", () => {
        const state = make_app_state();
        expect(home_view(state)).toBe("inbox");
        const others = ["mentions", "my_reactions", "starred", "drafts"];
        expect(ids(state)).toEqual(["inbox", "recent", "combined_feed", ...others]);
        state.user_settings.web_home_view = "all_messages";
        expect(ids(state)).toEqual(["combined_feed", "inbox", "recent", ...others]);
        state.user_settings.web_home_view = "recent_topics";
        expect(ids(state)).toEqual(["recent", "inbox", "combined_feed", ...others]);
    });

    it("lists scheduled messages and reminders only while there are some", () => {
        const state = make_app_state({
            scheduled_messages: {1: make_scheduled_message({scheduled_message_id: 1})},
            reminders: {2: make_reminder({reminder_id: 2})},
        });
        expect(ids(state).slice(-2)).toEqual(["scheduled", "reminders"]);
        expect(view(state, "scheduled")).toMatchObject({
            count: 1,
            quiet: true,
            notes: ["You have 1 scheduled message."],
        });
    });

    it("shows spectators only the views of what anyone may read", () => {
        const state = make_app_state({is_spectator: true});
        expect(ids(state).toSorted()).toEqual(["combined_feed", "recent"]);
        expect(view(state, "recent").notes).toEqual([]);
    });

    it("counts what is in the views, and says so", () => {
        const state = make_app_state({unread_mention_count: 2, starred_message_count: 3});
        state.user_settings.starred_message_counts = true;
        expect(view(state, "mentions")).toMatchObject({
            count: 2,
            quiet: false,
            notes: ["You have 2 unread mentions."],
        });
        expect(view(state, "starred")).toMatchObject({
            count: 3,
            notes: ["You have 3 starred messages."],
        });
        expect(view(state, "drafts", 1)).toMatchObject({count: 1, notes: ["You have 1 draft."]});
        expect(view(state, "inbox").notes).toEqual([
            "You have no unread messages.",
            "This is your home view.",
        ]);
        expect(view(state, "recent").notes).toEqual([]);

        // The tooltip tells the count that the user hid.
        state.user_settings.starred_message_counts = false;
        expect(view(state, "starred")).toMatchObject({
            count: 0,
            notes: ["You have 3 starred messages."],
        });
    });
});

describe("the folded and collapsed views", () => {
    it("fold the views after the mentions, if there are several", () => {
        const all = views(make_app_state());
        expect(foldable_views(all).map((each) => each.id)).toEqual([
            "my_reactions",
            "starred",
            "drafts",
        ]);
        expect(foldable_views(all.slice(0, 5))).toEqual([]);
    });

    // As Zulip's tests of get_built_in_primary_condensed_views.
    it("show five icons, the prioritized views first, and the rest in a menu", () => {
        const state = make_app_state();
        expect(get_built_in_primary_condensed_views(views(state)).map((each) => each.id)).toEqual([
            "inbox",
            "recent",
            "combined_feed",
            "mentions",
            "starred",
        ]);
        expect(get_built_in_popover_condensed_views(views(state)).map((each) => each.id)).toEqual([
            "my_reactions",
            "drafts",
        ]);
        const fragment = view_fragment("recent");
        state.navigation_views[fragment] = {fragment, is_pinned: false, name: null};
        expect(get_built_in_primary_condensed_views(views(state)).map((each) => each.id)).toEqual([
            "inbox",
            "combined_feed",
            "mentions",
            "starred",
            "my_reactions",
        ]);
        expect(get_built_in_popover_condensed_views(views(state)).map((each) => each.id)).toEqual([
            "recent",
            "drafts",
        ]);
    });
});

it("pins a view unless the user unpinned it", () => {
    const state = make_app_state();
    expect(is_view_pinned(state, "mentions")).toBe(true);
    const fragment = view_fragment("mentions");
    expect(fragment).toBe("narrow/is/mentioned");
    state.navigation_views[fragment] = {fragment, is_pinned: false, name: null};
    expect(is_view_pinned(state, "mentions")).toBe(false);
    expect(view(state, "mentions").is_pinned).toBe(false);
});

it("needs a server that keeps the pinned views", () => {
    const state = make_app_state();
    state.realm.zulip_feature_level = 390;
    expect(navigation_views_supported(state)).toBe(true);
    state.realm.zulip_feature_level = 389;
    expect(navigation_views_supported(state)).toBe(false);
});

it("names the shortcuts of the views that have one", () => {
    const hotkeys: [BuiltInView, string][] = [
        ["inbox", "Shift+I"],
        ["recent", "T"],
        ["combined_feed", "A"],
        ["mentions", "Ctrl+@"],
        ["starred", "*"],
        ["drafts", "D"],
        ["scheduled", ""],
    ];
    for (const [id, keys] of hotkeys) {
        expect(view_hotkey(id).join("+")).toBe(keys);
    }
});
