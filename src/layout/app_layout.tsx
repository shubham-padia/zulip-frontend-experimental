import "./app_layout.css";

import type {JSX} from "@solidjs/web";
import {
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    flush,
    onSettled,
} from "solid-js";
import * as z from "zod/mini";

import {LiveAnnouncer} from "../a11y/live_announcer.tsx";
import {NewMessageAnnouncer} from "../a11y/new_message_announcer.tsx";
import {SkipLink} from "../a11y/skip_link.tsx";
import {ComposeBox} from "../compose/compose_box.tsx";
import {create_compose_emoji_picker} from "../compose/compose_emoji_picker.tsx";
import {deferred_component} from "../deferred_component.tsx";
import {use_desktop_integration} from "../desktop_app/desktop_integration.ts";
import {DraftSavedNotice} from "../drafts/draft_saved_notice.tsx";
import {DraftsView} from "../drafts/drafts_view.tsx";
import {AppHotkeys} from "../hotkeys/app_hotkeys.tsx";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {InboxChannelView} from "../inbox/inbox_channel_view.tsx";
import {InboxView} from "../inbox/inbox_ui.tsx";
import {LeftSidebar} from "../left_sidebar/left_sidebar.tsx";
import {change_layout_around_feed} from "../message_feed/feed_place.ts";
import {MessageFeed} from "../message_feed/message_feed.tsx";
import type {Narrow} from "../narrow_url.ts";
import {NavbarAlerts} from "../navbar_alerts/navbar_alerts.tsx";
import {browser_notification_api} from "../notifications/desktop_notifications.ts";
import {NotificationsBanner} from "../notifications/notifications_banner.tsx";
import {use_message_notifications} from "../notifications/use_message_notifications.ts";
import {PopupBanners} from "../popup_banners/popup_banners.tsx";
import {RecentView} from "../recent_view/recent_view_ui.tsx";
import {RemindersView} from "../reminders/reminders_view.tsx";
import {media_preview_size_em} from "../rendered_markdown/thumbnail.ts";
import {RightSidebar} from "../right_sidebar/right_sidebar.tsx";
import {create_history_depth} from "../routing/history_depth.ts";
import {
    history_entry_shows_channels_list,
    set_history_entry_shows_channels_list,
} from "../routing/history_entry.ts";
import {follow_moved_links} from "../routing/moved_links.ts";
import {create_narrow_route} from "../routing/narrow_route.ts";
import {ScheduledMessagesIndicator} from "../scheduled_messages/scheduled_messages_indicator.tsx";
import {ScheduledMessagesView} from "../scheduled_messages/scheduled_messages_view.tsx";
import {read_user_setting} from "../settings/settings_data.ts";
import {create_settings_route} from "../settings/settings_route.ts";
import {use_app} from "../state/app_context.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {shared_unread_counts} from "../state/unread_counts.ts";
import type {HiddenSidebars} from "../storage/sidebar_storage.ts";
import {load_hidden_sidebars, save_hidden_sidebars} from "../storage/sidebar_storage.ts";
import {TooltipLayer} from "../tooltips/tooltip_layer.tsx";
import type {ViewKind} from "../views/view_title.tsx";
import {ViewTitle, view_document_title, view_name} from "../views/view_title.tsx";

import {color_scheme_css} from "./color_scheme.ts";
import {use_unread_favicon} from "./favicon.ts";
import {
    information_density_css,
    min_width_query,
    user_font_size_px,
} from "./information_density.ts";
import {create_media_query} from "./media_query.ts";
import {NarrowTitle, narrow_document_title, narrow_name} from "./narrow_title.tsx";
import {Navbar} from "./navbar.tsx";
import {up_hash} from "./navbar_back_button.tsx";
import {PhoneBar} from "./phone_bar.tsx";
import type {PhoneTab} from "./phone_tabs.tsx";
import {PhoneTabs} from "./phone_tabs.tsx";
import {SheetTitle} from "./sheet_title.tsx";
import {UserListContext} from "./user_list_context.ts";

const OVERLAY_WAIT_MS = 1000;
// An overlay or a popover opened before this arrives shows once it
// does.
const OverlayLayer = deferred_component(
    async () => (await import("./overlay_layer.tsx")).OverlayLayer,
);

// Which sidebar is open as an overlay, on screens too narrow to show
// it as a column. Opening one closes the other.
type OpenOverlay = "left" | "right" | undefined;

// The logged-in app: the navbar on top, then three columns: the left
// sidebar, the messages with the compose box below them, and the user
// list, both on one sheet.
export function AppLayout(): JSX.Element {
    const {state, actions} = use_app();
    const route = create_narrow_route(state);
    follow_moved_links({route, state, actions});
    const settings = create_settings_route();
    const history_depth = create_history_depth();
    const narrow = createMemo(() => {
        const current = route();
        return current.kind === "narrow" ? current.narrow : undefined;
    });
    const anchor_message_id = createMemo(() => {
        const current = route();
        return current.kind === "narrow" ? current.anchor_message_id : undefined;
    });
    // The Inbox view of one channel, whose navbar and left sidebar
    // show its channel as a channel narrow would, as in the web app.
    const channel_topics = createMemo(() => {
        const current = route();
        return current.kind === "channel_topics" ? current : undefined;
    });
    const channel_topics_narrow = createMemo((): Narrow | undefined => {
        const channel_id = channel_topics()?.channel_id;
        return channel_id === undefined ? undefined : {kind: "channel", channel_id};
    });
    // The hash of a view that is not a narrow, such as #inbox, which
    // the left sidebar marks as current.
    const view_hash = createMemo((): string => {
        const current = route();
        if (current.kind === "unsupported") {
            return current.hash;
        }
        return current.kind === "narrow" || current.kind === "channel_topics"
            ? ""
            : `#${current.kind}`;
    });
    const view = createMemo((): ViewKind | undefined => {
        const kind = route().kind;
        return kind === "inbox" ||
            kind === "recent" ||
            kind === "drafts" ||
            kind === "scheduled" ||
            kind === "reminders"
            ? kind
            : undefined;
    });
    // The overlays load after the first messages, which they would
    // otherwise slow down, but not much later when those are slow.
    const [overlay_wait_over, set_overlay_wait_over] = createSignal(false);
    onSettled(() => {
        const timer = setTimeout(() => {
            set_overlay_wait_over(true);
        }, OVERLAY_WAIT_MS);
        return () => {
            clearTimeout(timer);
        };
    });
    const overlays_wanted = createMemo((previous?: boolean): boolean => {
        if (previous === true || overlay_wait_over() || settings.route() !== undefined) {
            return true;
        }
        const current = narrow();
        return current === undefined || state.narrows[narrow_key(current)]?.loading === false;
    });
    const notification_api = browser_notification_api();
    use_message_notifications({narrow, api: notification_api});
    use_unread_favicon(state);
    use_desktop_integration();
    const {tab_title_prefix} = shared_unread_counts(state);
    // The last narrow shown, whose drafts the drafts view lists first.
    // A memo, rather than an effect that sets a signal, so that it
    // is never a frame behind the narrow.
    const previous_narrow = createMemo(
        (previous?: Narrow): Narrow | undefined => narrow() ?? previous,
    );
    const emoji_picker = create_compose_emoji_picker();
    const left_sidebar_id = createUniqueId();
    const right_sidebar_id = createUniqueId();
    // As the web app's theme setting: it changes the page live, from
    // user_settings events.
    createEffect(
        () => color_scheme_css(read_user_setting(state.settings_data, "color_scheme", z.number())),
        (color_scheme) => {
            document.documentElement.style.setProperty("--page-color-scheme", color_scheme);
            return () => {
                document.documentElement.style.removeProperty("--page-color-scheme");
            };
        },
    );
    const font_size_px = (): number | undefined => user_font_size_px(state.settings_data);
    // As the web app's font size and line spacing settings: they
    // resize the app's text live, from user_settings events.
    createEffect(
        () =>
            information_density_css(
                font_size_px(),
                read_user_setting(state.settings_data, "web_line_height_percent", z.number()),
            ),
        (variables) => {
            const root = document.documentElement.style;
            for (const [name, value] of Object.entries(variables)) {
                root.setProperty(name, value);
            }
            return () => {
                for (const name of Object.keys(variables)) {
                    root.removeProperty(name);
                }
            };
        },
    );
    // As the web app's thumbnail.set_media_preview_size_css_variable.
    createEffect(
        () => media_preview_size_em(state.settings_data),
        (size_em) => {
            const root = document.documentElement.style;
            root.setProperty("--media-preview-max-height", `${size_em}em`);
            return () => {
                root.removeProperty("--media-preview-max-height");
            };
        },
    );
    createEffect(
        () => {
            const current_view = view();
            const prefix = tab_title_prefix();
            return current_view === undefined
                ? narrow_document_title(narrow() ?? channel_topics_narrow(), state, prefix)
                : view_document_title(current_view, state, prefix);
        },
        (title) => {
            const previous_title = document.title;
            document.title = title;
            return () => {
                document.title = previous_title;
            };
        },
    );

    // As in the web app, a sidebar shows as a column from Zulip's md
    // (left) or xl (user list) breakpoint up, where its navbar button
    // hides it and shows it again, remembering the choice. Below,
    // the button opens it as an overlay.
    const left_sidebar_is_column = create_media_query(() => min_width_query(768, font_size_px()));
    const right_sidebar_is_column = create_media_query(() => min_width_query(1200, font_size_px()));
    // A phone has a bar and tabs of its own instead of the navbar, and
    // the left sidebar's content is a screen under one of the tabs.
    // The unit tests' jsdom, without matchMedia, has the navbar.
    const is_phone = (): boolean =>
        typeof window.matchMedia === "function" && !left_sidebar_is_column();
    const [hidden_sidebars, set_hidden_sidebars] =
        createSignal<HiddenSidebars>(load_hidden_sidebars());
    const toggle_hidden_sidebar = (sidebar: keyof HiddenSidebars): void => {
        const hidden = {...hidden_sidebars(), [sidebar]: !hidden_sidebars()[sidebar]};
        change_layout_around_feed(() => {
            set_hidden_sidebars(hidden);
        });
        save_hidden_sidebars(hidden);
    };

    // On narrow screens the sidebars are overlays, closed until a
    // navbar button opens one.
    // As in the web app, another view closes the overlay, and so does a
    // window resized until a sidebar becomes a column, or stops being
    // one.
    const [open_overlay, set_open_overlay] = createSignal<OpenOverlay>(() => {
        route();
        left_sidebar_is_column();
        right_sidebar_is_column();
        // Going back from a conversation that was opened from the list
        // of channels returns to the list.
        return is_phone() && history_entry_shows_channels_list() ? "left" : undefined;
    });
    createEffect(
        () => is_phone() && open_overlay() === "left",
        (shows_list) => {
            set_history_entry_shows_channels_list(shows_list);
        },
    );
    const current_tab = createMemo((): PhoneTab | undefined => {
        if (open_overlay() === "left") {
            return "channels";
        }
        const current_view = view();
        if (current_view === "inbox" || current_view === "recent") {
            return current_view;
        }
        return narrow()?.kind === "mentions" ? "mentions" : undefined;
    });
    // The large title of a phone's main screens: those with a tab, and
    // the home view.
    const phone_title = (): string | undefined => {
        switch (current_tab()) {
            case "inbox":
                return $t({defaultMessage: "Inbox"});
            case "recent":
                return $t({defaultMessage: "Recent"});
            case "channels":
                return $t({defaultMessage: "Channels"});
            case "mentions":
                return $t({defaultMessage: "Mentions"});
            default: {
                const current = narrow();
                return current?.kind === "combined_feed" && up_hash(current, state) === undefined
                    ? narrow_name(current, state)
                    : undefined;
            }
        }
    };
    const phone_view_name = (): string | undefined => {
        const current_view = view();
        return current_view === undefined
            ? $t({defaultMessage: "Invalid URL"})
            : view_name(current_view);
    };
    let start_message: (() => void) | undefined;
    let left_sidebar_element: HTMLElement | undefined;
    let main_element: HTMLElement | undefined;
    let left_toggle_button: HTMLButtonElement | undefined;
    let right_toggle_button: HTMLElement | undefined;
    let user_filter_input: HTMLInputElement | undefined;
    const toggle_overlay = (overlay: OpenOverlay): void => {
        set_open_overlay((open) => (open === overlay ? undefined : overlay));
    };
    // Opening an overlay moves focus into it, and closing it returns
    // focus to the button that opened it. The user list's overlay
    // focuses its filter, as the web app does.
    createEffect(
        () => open_overlay(),
        (open, was_open) => {
            if (open === "left") {
                left_sidebar_element?.focus();
            } else if (open === "right") {
                user_filter_input?.focus();
            } else if (was_open === "left") {
                left_toggle_button?.focus();
            } else if (was_open === "right") {
                right_toggle_button?.focus();
            }
        },
    );
    // Esc closes a sidebar overlay first, before the compose box.
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.overlay,
        while_typing: true,
        run() {
            if (open_overlay() === undefined) {
                return false;
            }
            set_open_overlay(undefined);
            return true;
        },
    });
    // As in the web app, the closed compose box shows in these views
    // too, to start a new conversation.
    const has_compose_box = (): boolean =>
        narrow() !== undefined ||
        view() === "inbox" ||
        view() === "recent" ||
        view() === "drafts" ||
        channel_topics() !== undefined;
    // As in the web app, an organization that turned off presence
    // has no user list, and spectators see none.
    const show_user_list = (): boolean =>
        !state.realm.realm_presence_disabled && !state.is_spectator;
    // Q and W show a hidden left sidebar or user list first, as the
    // web app's sidebar_ui.initiate_search and
    // activity_ui.initiate_search. The left sidebar's own Q handler
    // then focuses its filter, or its topic filter while zoomed in.
    function show_sidebar(sidebar: keyof HiddenSidebars): void {
        const is_column = sidebar === "left" ? left_sidebar_is_column() : right_sidebar_is_column();
        if (is_column) {
            if (hidden_sidebars()[sidebar]) {
                toggle_hidden_sidebar(sidebar);
            }
        } else if (open_overlay() !== sidebar) {
            set_open_overlay(sidebar);
        }
        // The sidebar shows before its filter can take focus.
        flush();
    }
    function open_user_list(): void {
        show_sidebar("right");
        user_filter_input?.focus();
    }
    use_hotkeys({
        keys: ["Q", "W"],
        priority: hotkey_priority.app,
        run(key) {
            if (key === "Q") {
                show_sidebar("left");
                return false;
            }
            if (!show_user_list()) {
                return false;
            }
            open_user_list();
            return true;
        },
    });

    return (
        <div
            class={[
                "app-layout",
                {
                    "app-layout-fluid": state.user_settings.fluid_layout_width,
                    "app-layout-phone-main": is_phone() && phone_title() !== undefined,
                    "app-layout-phone-main-feed":
                        narrow() !== undefined && open_overlay() === undefined,
                    "app-layout-without-user-list": !show_user_list(),
                    "app-layout-left-sidebar-hidden": hidden_sidebars().left,
                    "app-layout-right-sidebar-hidden": hidden_sidebars().right,
                },
            ]}
        >
            <SkipLink target={() => main_element} />
            <NavbarAlerts />
            <Show
                when={is_phone()}
                fallback={
                    <Navbar
                        narrow={narrow()}
                        loads_appearance_controls={overlays_wanted()}
                        left_sidebar_open={
                            left_sidebar_is_column()
                                ? !hidden_sidebars().left
                                : open_overlay() === "left"
                        }
                        left_sidebar_id={left_sidebar_id}
                        left_toggle_button_ref={(element) => {
                            left_toggle_button = element;
                        }}
                        on_toggle_left_sidebar={() => {
                            if (left_sidebar_is_column()) {
                                toggle_hidden_sidebar("left");
                            } else {
                                toggle_overlay("left");
                            }
                        }}
                        right_sidebar={
                            show_user_list()
                                ? {
                                      open: right_sidebar_is_column()
                                          ? !hidden_sidebars().right
                                          : open_overlay() === "right",
                                      id: right_sidebar_id,
                                      toggle_button_ref(element) {
                                          right_toggle_button = element;
                                      },
                                      on_toggle() {
                                          if (right_sidebar_is_column()) {
                                              toggle_hidden_sidebar("right");
                                          } else {
                                              toggle_overlay("right");
                                          }
                                      },
                                  }
                                : undefined
                        }
                    />
                }
            >
                <PhoneBar
                    title={phone_title()}
                    narrow={narrow() ?? channel_topics_narrow()}
                    view_name={phone_view_name()}
                    search_narrow={narrow()}
                    history_depth={history_depth()}
                    can_start_message={
                        has_compose_box() && !state.is_spectator && open_overlay() !== "right"
                    }
                    on_new_message={() => {
                        set_open_overlay(undefined);
                        flush();
                        start_message?.();
                    }}
                    user_list={
                        show_user_list()
                            ? {
                                  open: open_overlay() === "right",
                                  id: right_sidebar_id,
                                  button_ref(element) {
                                      right_toggle_button = element;
                                  },
                                  on_toggle() {
                                      toggle_overlay("right");
                                  },
                              }
                            : undefined
                    }
                />
            </Show>
            <AppHotkeys narrow={narrow()} view={view()} />
            <TooltipLayer />
            <div class="app-body">
                <Show when={open_overlay()}>
                    {(overlay) => (
                        <div
                            class={["sidebar-backdrop", `sidebar-backdrop-${overlay()}`]}
                            onClick={() => {
                                set_open_overlay(undefined);
                            }}
                        />
                    )}
                </Show>
                <nav
                    ref={(element) => {
                        left_sidebar_element = element;
                    }}
                    id={left_sidebar_id}
                    tabindex="-1"
                    class={[
                        "app-left-column",
                        is_phone() ? "page-colors" : "frame-colors",
                        {"app-left-column-open": open_overlay() === "left"},
                    ]}
                    aria-label={$t({defaultMessage: "Channels and topics"})}
                    onClick={(event) => {
                        // The row of the view under the list leads
                        // back to it.
                        if (
                            is_phone() &&
                            event.target instanceof Element &&
                            event.target.closest("a")?.hash === window.location.hash
                        ) {
                            set_open_overlay(undefined);
                        }
                    }}
                >
                    <LeftSidebar
                        narrow={narrow() ?? channel_topics_narrow()}
                        hash={view_hash()}
                        marks_current_view={!is_phone()}
                    />
                </nav>
                <div class="app-sheet">
                    <main
                        ref={(element) => {
                            main_element = element;
                        }}
                        class="app-main-column"
                    >
                        <Show when={!state.is_spectator}>
                            <NotificationsBanner api={notification_api} />
                        </Show>
                        <PopupBanners />
                        <Show
                            when={narrow()}
                            fallback={
                                <div class="message-sheet message-sheet-with-list">
                                    <Show
                                        when={view()}
                                        fallback={
                                            <Show when={channel_topics_narrow()}>
                                                {(channel_narrow) => (
                                                    <SheetTitle>
                                                        <NarrowTitle narrow={channel_narrow()} />
                                                    </SheetTitle>
                                                )}
                                            </Show>
                                        }
                                    >
                                        {(current_view) => (
                                            <SheetTitle>
                                                <ViewTitle view={current_view()} />
                                            </SheetTitle>
                                        )}
                                    </Show>
                                    <Switch
                                        fallback={
                                            <div class="unsupported-view">
                                                <h1 class="unsupported-view-message">
                                                    {$t({defaultMessage: "Invalid URL"})}
                                                </h1>
                                                <a class="unsupported-view-link" href="#feed">
                                                    {$t({defaultMessage: "Go to combined feed"})}
                                                </a>
                                            </div>
                                        }
                                    >
                                        <Match when={view() === "inbox"}>
                                            <InboxView />
                                        </Match>
                                        <Match when={channel_topics()}>
                                            {(current) => (
                                                <InboxChannelView
                                                    channel_id={current().channel_id}
                                                />
                                            )}
                                        </Match>
                                        <Match when={view() === "recent"}>
                                            <RecentView />
                                        </Match>
                                        <Match when={view() === "drafts"}>
                                            <DraftsView previous_narrow={previous_narrow()} />
                                        </Match>
                                        <Match when={view() === "scheduled"}>
                                            <ScheduledMessagesView />
                                        </Match>
                                        <Match when={view() === "reminders"}>
                                            <RemindersView />
                                        </Match>
                                    </Switch>
                                </div>
                            }
                        >
                            {(current_narrow) => (
                                <div class="message-sheet">
                                    <UserListContext
                                        value={() =>
                                            show_user_list() ? open_user_list : undefined
                                        }
                                    >
                                        <MessageFeed
                                            narrow={current_narrow()}
                                            anchor_message_id={anchor_message_id()}
                                        />
                                    </UserListContext>
                                    <NewMessageAnnouncer narrow={current_narrow()} />
                                </div>
                            )}
                        </Show>
                        {/* One box for every view, so that going to another
                            view keeps the focus in an open message. */}
                        <Show when={has_compose_box()}>
                            <div class="compose-area">
                                <Show when={narrow()}>
                                    {(current_narrow) => (
                                        <ScheduledMessagesIndicator narrow={current_narrow()} />
                                    )}
                                </Show>
                                <ComposeBox
                                    narrow={narrow()}
                                    start_narrow={channel_topics_narrow()}
                                    at_message={anchor_message_id() !== undefined}
                                    new_message_ref={(start) => {
                                        start_message = start;
                                    }}
                                    on_emoji_button={emoji_picker.open}
                                />
                                {emoji_picker.view()}
                            </div>
                        </Show>
                    </main>
                    <Show when={show_user_list()}>
                        <aside
                            id={right_sidebar_id}
                            class={[
                                "app-right-column",
                                {"app-right-column-open": open_overlay() === "right"},
                            ]}
                            aria-label={$t({defaultMessage: "Users"})}
                        >
                            <RightSidebar
                                narrow={narrow() ?? channel_topics_narrow()}
                                filter_input_ref={(element) => {
                                    user_filter_input = element;
                                }}
                            />
                        </aside>
                    </Show>
                </div>
            </div>
            <Show when={is_phone()}>
                <PhoneTabs
                    current={current_tab()}
                    shown={phone_title() !== undefined && open_overlay() !== "right"}
                    sidebar_id={left_sidebar_id}
                    loads_appearance_controls={overlays_wanted()}
                    channels_button_ref={(element) => {
                        left_toggle_button = element;
                    }}
                    on_channels={() => {
                        set_open_overlay("left");
                    }}
                    on_view={() => {
                        set_open_overlay(undefined);
                    }}
                />
            </Show>
            <DraftSavedNotice />
            <Show when={overlays_wanted()}>
                <OverlayLayer settings={settings} view={view()} />
            </Show>
            <LiveAnnouncer />
        </div>
    );
}
