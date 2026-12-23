// The left sidebar and the user list. As in the web app, each shows as
// a column from Zulip's md (left) or xl (user list) breakpoint up,
// where its navbar button hides it and shows it again, remembering the
// choice. Below, the button opens it as an overlay, and opening one
// closes the other.

import {createEffect, createSignal, flush} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {change_layout_around_feed} from "../message_feed/feed_place.ts";
import type {PhoneScreen} from "../routing/history_entry.ts";
import {
    history_entry_phone_screen,
    set_history_entry_phone_screen,
} from "../routing/history_entry.ts";
import type {HiddenSidebars} from "../storage/sidebar_storage.ts";
import {load_hidden_sidebars, save_hidden_sidebars} from "../storage/sidebar_storage.ts";

import {min_width_query} from "./information_density.ts";
import {create_media_query} from "./media_query.ts";

export type Sidebar = keyof HiddenSidebars;

// What can lie over the view: a sidebar, or the page of a phone's You
// tab.
export type AppOverlay = Sidebar | "you";

const overlay_of_phone_screen: Record<PhoneScreen, AppOverlay> = {channels: "left", you: "you"};

function phone_screen_of_overlay(overlay: AppOverlay | undefined): PhoneScreen | undefined {
    switch (overlay) {
        case "left":
            return "channels";
        case "you":
            return "you";
        default:
            return undefined;
    }
}

export type AppSidebars = {
    // A phone has a bar and tabs of its own instead of the navbar, and
    // the left sidebar's content is a screen under one of the tabs.
    is_phone: () => boolean;
    overlay: () => AppOverlay | undefined;
    open_overlay: (overlay: AppOverlay) => void;
    close_overlay: () => void;
    // Whether the user hid the column.
    is_hidden: (sidebar: Sidebar) => boolean;
    is_shown: (sidebar: Sidebar) => boolean;
    toggle: (sidebar: Sidebar) => void;
    // Shows the user list, with the focus in its filter.
    open_user_list: () => void;
    // What the focus moves between, for the layout to fill in.
    elements: {
        left_sidebar?: HTMLElement;
        user_filter_input?: HTMLInputElement;
        left_toggle_button?: HTMLElement;
        right_toggle_button?: HTMLElement;
        you_page?: HTMLElement;
        you_button?: HTMLElement;
    };
};

export function create_app_sidebars(options: {
    font_size_px: () => number | undefined;
    // Reads the route, since another view closes the overlay.
    track_route: () => void;
    has_user_list: () => boolean;
}): AppSidebars {
    const left_is_column = create_media_query(() => min_width_query(768, options.font_size_px()));
    const right_is_column = create_media_query(() => min_width_query(1200, options.font_size_px()));
    const is_column = (sidebar: Sidebar): boolean =>
        sidebar === "left" ? left_is_column() : right_is_column();
    // The unit tests' jsdom, without matchMedia, has the navbar.
    const is_phone = (): boolean => typeof window.matchMedia === "function" && !left_is_column();
    const elements: AppSidebars["elements"] = {};

    const [hidden, set_hidden] = createSignal<HiddenSidebars>(load_hidden_sidebars());
    function toggle_hidden(sidebar: Sidebar): void {
        const new_hidden = {...hidden(), [sidebar]: !hidden()[sidebar]};
        change_layout_around_feed(() => {
            set_hidden(new_hidden);
        });
        save_hidden_sidebars(new_hidden);
    }

    // As in the web app, another view closes the overlay, and so does a
    // window resized until a sidebar becomes a column, or stops being
    // one.
    const [overlay, set_overlay] = createSignal<AppOverlay | undefined>(() => {
        options.track_route();
        left_is_column();
        right_is_column();
        // Going back from a conversation that was opened from the list
        // of channels returns to the list.
        const screen = is_phone() ? history_entry_phone_screen() : undefined;
        return screen === undefined ? undefined : overlay_of_phone_screen[screen];
    });
    function close_overlay(): void {
        set_overlay(undefined);
    }
    createEffect(
        () => (is_phone() ? phone_screen_of_overlay(overlay()) : undefined),
        (screen) => {
            set_history_entry_phone_screen(screen);
        },
    );
    // Opening an overlay moves focus into it, and closing it returns
    // focus to the button that opened it. The user list's overlay
    // focuses its filter, as the web app does.
    const focus_target_when_open: Record<AppOverlay, () => HTMLElement | undefined> = {
        left: () => elements.left_sidebar,
        right: () => elements.user_filter_input,
        you: () => elements.you_page,
    };
    const focus_target_when_closed: Record<AppOverlay, () => HTMLElement | undefined> = {
        left: () => elements.left_toggle_button,
        right: () => elements.right_toggle_button,
        you: () => elements.you_button,
    };
    createEffect(
        () => overlay(),
        (open, was_open) => {
            if (open !== undefined) {
                focus_target_when_open[open]()?.focus();
            } else if (was_open !== undefined) {
                focus_target_when_closed[was_open]()?.focus();
            }
        },
    );
    // Esc closes an overlay first, before the compose box.
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.overlay,
        while_typing: true,
        run() {
            if (overlay() === undefined) {
                return false;
            }
            close_overlay();
            return true;
        },
    });

    // Q and W show a hidden left sidebar or user list first, as the
    // web app's sidebar_ui.initiate_search and
    // activity_ui.initiate_search. The left sidebar's own Q handler
    // then focuses its filter, or its topic filter while zoomed in.
    function show(sidebar: Sidebar): void {
        if (is_column(sidebar)) {
            if (hidden()[sidebar]) {
                toggle_hidden(sidebar);
            }
        } else if (overlay() !== sidebar) {
            set_overlay(sidebar);
        }
        // The sidebar shows before its filter can take focus.
        flush();
    }
    function open_user_list(): void {
        show("right");
        elements.user_filter_input?.focus();
    }
    use_hotkeys({
        keys: ["Q", "W"],
        priority: hotkey_priority.app,
        run(key) {
            if (key === "Q") {
                show("left");
                return false;
            }
            if (!options.has_user_list()) {
                return false;
            }
            open_user_list();
            return true;
        },
    });

    return {
        is_phone,
        overlay,
        open_overlay(new_overlay) {
            set_overlay(new_overlay);
        },
        close_overlay,
        is_hidden: (sidebar) => hidden()[sidebar],
        is_shown: (sidebar) => (is_column(sidebar) ? !hidden()[sidebar] : overlay() === sidebar),
        toggle(sidebar) {
            if (is_column(sidebar)) {
                toggle_hidden(sidebar);
            } else {
                set_overlay((open) => (open === sidebar ? undefined : sidebar));
            }
        },
        open_user_list,
        elements,
    };
}
