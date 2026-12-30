import "./app_layout.css";

import type {JSX} from "@solidjs/web";
import {
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    flush,
    onSettled,
} from "solid-js";

import {LiveAnnouncer} from "../a11y/live_announcer.tsx";
import {NewMessageAnnouncer} from "../a11y/new_message_announcer.tsx";
import {SkipLink} from "../a11y/skip_link.tsx";
import {ComposeBox} from "../compose/compose_box.tsx";
import {create_compose_emoji_picker} from "../compose/compose_emoji_picker.tsx";
import {use_failed_messages} from "../compose/failed_messages.ts";
import {deferred_component} from "../deferred_component.tsx";
import {use_desktop_integration} from "../desktop_app/desktop_integration.ts";
import {DraftSavedNotice} from "../drafts/draft_saved_notice.tsx";
import {AppHotkeys} from "../hotkeys/app_hotkeys.tsx";
import {$t} from "../i18n.ts";
import {start_direct_message} from "../left_sidebar/dm_section_actions.tsx";
import {LeftSidebar} from "../left_sidebar/left_sidebar.tsx";
import {PhoneChannels} from "../left_sidebar/phone_channels.tsx";
import {create_phone_list} from "../left_sidebar/phone_list.ts";
import {SidebarRail} from "../left_sidebar/sidebar_rail.tsx";
import {CloseSidebarContext} from "../left_sidebar/start_message.ts";
import {MessageFeed} from "../message_feed/message_feed.tsx";
import type {Narrow} from "../narrow_url.ts";
import {NavbarAlerts} from "../navbar_alerts/navbar_alerts.tsx";
import {browser_notification_api} from "../notifications/desktop_notifications.ts";
import {NotificationsBanner} from "../notifications/notifications_banner.tsx";
import {use_message_notifications} from "../notifications/use_message_notifications.ts";
import {PopupBanners} from "../popup_banners/popup_banners.tsx";
import {RightSidebar} from "../right_sidebar/right_sidebar.tsx";
import {close_beside_inbox, is_open_beside_inbox} from "../routing/beside_inbox.ts";
import {create_steps_to_view_before} from "../routing/history_depth.ts";
import {follow_moved_links} from "../routing/moved_links.ts";
import {create_narrow_route, create_shown_route} from "../routing/narrow_route.ts";
import {ScheduledMessagesIndicator} from "../scheduled_messages/scheduled_messages_indicator.tsx";
import {create_search_window} from "../search/create_search_window.tsx";
import {empty_contents} from "../search/search_contents.ts";
import {create_settings_route} from "../settings/settings_route.ts";
import {use_app} from "../state/app_context.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {shared_unread_counts} from "../state/unread_counts.ts";
import {TooltipLayer} from "../tooltips/tooltip_layer.tsx";
import {ViewErrorBoundary} from "../views/view_error_boundary.tsx";
import type {ViewKind} from "../views/view_title.tsx";
import {view_document_title, view_name} from "../views/view_title.tsx";

import {create_app_sidebars} from "./app_sidebars.ts";
import {ConversationPane} from "./conversation_pane.tsx";
import {use_unread_favicon} from "./favicon.ts";
import {create_has_room} from "./has_room.ts";
import {scaled_px, user_font_size_px} from "./information_density.ts";
import type {ChannelNarrow} from "./main_view.tsx";
import {MainView} from "./main_view.tsx";
import {narrow_document_title, narrow_name} from "./narrow_title.tsx";
import {Navbar} from "./navbar.tsx";
import {up_hash} from "./navbar_back_button.tsx";
import {NoConversationOpen} from "./no_conversation_open.tsx";
import {use_page_appearance} from "./page_appearance.ts";
import {PhoneBar} from "./phone_bar.tsx";
import type {PhoneTab} from "./phone_tabs.tsx";
import {PhoneTabs} from "./phone_tabs.tsx";
import {PhoneYou} from "./phone_you.tsx";
import {SidebarResizeEdge} from "./sidebar_resize_edge.tsx";
import {create_sidebar_width} from "./sidebar_width.ts";
import {UserListContext} from "./user_list_context.ts";

// The Inbox and a conversation fit beside each other from this width of
// the sheet without the user list.
const MIN_SPLIT_WIDTH_PX = 860;
const OVERLAY_WAIT_MS = 1000;
// An overlay or a popover opened before this arrives shows once it
// does.
const OverlayLayer = deferred_component(
    async () => (await import("./overlay_layer.tsx")).OverlayLayer,
);

// The logged-in app: the navbar on top, then three columns: the left
// sidebar, the messages with the compose box below them, and the user
// list, both on one sheet.
export function AppLayout(): JSX.Element {
    const {state, actions} = use_app();
    const route = create_narrow_route(state);
    // The route of the conversation on screen, which may be open beside
    // the Inbox.
    const shown_route = create_shown_route(state, route);
    follow_moved_links({route: shown_route, state, actions});
    const settings = create_settings_route();
    const steps_to_view_before = create_steps_to_view_before();
    const narrow = createMemo(() => {
        const current = shown_route();
        return current.kind === "narrow" ? current.narrow : undefined;
    });
    const anchor_message_id = createMemo(() => {
        const current = shown_route();
        return current.kind === "narrow" ? current.anchor_message_id : undefined;
    });
    // The Inbox view of one channel, whose navbar and left sidebar
    // show its channel as a channel narrow would, as in the web app.
    const channel_topics_narrow = createMemo((): ChannelNarrow | undefined => {
        const current = route();
        return current.kind === "channel_topics"
            ? {kind: "channel", channel_id: current.channel_id}
            : undefined;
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
    let main_element: HTMLElement | undefined;
    const has_room_beside_list = create_has_room({
        element: () => main_element,
        min_width_px: MIN_SPLIT_WIDTH_PX,
        font_size_px: () => user_font_size_px(state.settings_data),
    });
    const opens_beside = createMemo(() => view() === "inbox" && has_room_beside_list());
    const is_from_inbox = createMemo(() => view() === "inbox" && narrow() !== undefined);
    // What the whole sheet shows: with a conversation beside the Inbox,
    // that is the Inbox.
    const main_narrow = createMemo(() => (opens_beside() ? undefined : narrow()));
    const search_window = create_search_window(main_narrow);
    const main_view = createMemo(() => (is_from_inbox() && !opens_beside() ? undefined : view()));
    // The left sidebar marks the Inbox, where the user is.
    const sidebar_narrow = (): Narrow | undefined =>
        is_from_inbox() ? undefined : (narrow() ?? channel_topics_narrow());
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
    // A link to the Inbox leads back to it from its conversation, though
    // the address stays the same.
    onSettled(() => {
        const on_click = (event: MouseEvent): void => {
            const link = event.target instanceof Element ? event.target.closest("a") : null;
            if (
                is_open_beside_inbox() &&
                link?.hash === "#inbox" &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.shiftKey
            ) {
                close_beside_inbox();
            }
        };
        document.addEventListener("click", on_click);
        return () => {
            document.removeEventListener("click", on_click);
        };
    });
    const notification_api = browser_notification_api();
    use_message_notifications({narrow, api: notification_api});
    use_unread_favicon(state);
    use_desktop_integration();
    use_failed_messages({state, actions});
    const {tab_title_prefix} = shared_unread_counts(state);
    // The last narrow shown, whose drafts the drafts view lists first.
    // A memo, rather than an effect that sets a signal, so that it
    // is never a frame behind the narrow.
    const previous_narrow = createMemo(
        (previous?: Narrow): Narrow | undefined => narrow() ?? previous,
    );
    const conversation_name = createMemo((): string | undefined => {
        const current = narrow();
        return current === undefined ? undefined : narrow_name(current, state);
    });
    const emoji_picker = create_compose_emoji_picker();
    const left_sidebar_id = createUniqueId();
    const right_sidebar_id = createUniqueId();
    const you_page_id = createUniqueId();
    use_page_appearance(state);
    createEffect(
        () => {
            const current_view = main_view();
            const prefix = tab_title_prefix();
            return current_view === undefined
                ? narrow_document_title(main_narrow() ?? channel_topics_narrow(), state, prefix)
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

    // As in the web app, an organization that turned off presence
    // has no user list, and spectators see none.
    const show_user_list = (): boolean =>
        !state.realm.realm_presence_disabled && !state.is_spectator;
    const sidebars = create_app_sidebars({
        font_size_px: () => user_font_size_px(state.settings_data),
        track_route: route,
        has_user_list: show_user_list,
    });
    const {is_phone, overlay: open_overlay} = sidebars;
    const sidebar_width = create_sidebar_width();
    const [phone_list, set_phone_list] = create_phone_list();
    // A user list that is hidden from the start, as on phones, is drawn
    // when it first shows. It takes long in a large organization.
    const has_shown_user_list = createMemo(
        (previous?: boolean): boolean => previous === true || sidebars.is_shown("right"),
    );
    const current_tab = createMemo((): PhoneTab | undefined => {
        if (open_overlay() === "left") {
            return "channels";
        }
        if (open_overlay() === "you") {
            return "you";
        }
        const current_view = main_view();
        if (current_view === "inbox" || current_view === "recent") {
            return current_view;
        }
        return main_narrow()?.kind === "mentions" ? "mentions" : undefined;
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
                return phone_list() === "direct_messages" && !state.is_spectator
                    ? $t({defaultMessage: "Direct messages"})
                    : $t({defaultMessage: "Channels"});
            case "mentions":
                return $t({defaultMessage: "Mentions"});
            case "you":
                return $t({defaultMessage: "You"});
            default: {
                const current = main_narrow();
                return current?.kind === "combined_feed" && up_hash(current, state) === undefined
                    ? narrow_name(current, state)
                    : undefined;
            }
        }
    };
    // From a phone's list of channels and direct messages.
    function new_direct_message(): void {
        sidebars.close_overlay();
        flush();
        start_direct_message(state, main_narrow());
    }
    const phone_view_name = (): string | undefined => {
        const current_view = main_view();
        return current_view === undefined
            ? $t({defaultMessage: "Invalid URL"})
            : view_name(current_view);
    };
    // A phone's menus, which its You page opens.
    let help_menu: HTMLElement | undefined;
    let gear_menu: HTMLElement | undefined;
    let start_message: (() => void) | undefined;
    // As in the web app, the closed compose box shows in these views
    // too, to start a new conversation.
    const has_compose_box = (): boolean =>
        narrow() !== undefined || view() !== undefined || channel_topics_narrow() !== undefined;
    return (
        <div
            class={[
                "app-layout",
                {
                    "app-layout-fluid": state.user_settings.fluid_layout_width,
                    "app-layout-phone-main": is_phone() && phone_title() !== undefined,
                    "app-layout-phone-main-feed":
                        main_narrow() !== undefined && open_overlay() === undefined,
                    "app-layout-without-user-list": !show_user_list(),
                    "app-layout-left-sidebar-hidden": sidebars.is_hidden("left"),
                    "app-layout-right-sidebar-hidden": sidebars.is_hidden("right"),
                },
            ]}
            style={{"--open-left-sidebar-width": sidebar_width.css()}}
        >
            <SkipLink target={() => main_element} />
            <NavbarAlerts />
            <Show
                when={is_phone()}
                fallback={
                    <Navbar
                        narrow={main_narrow()}
                        on_search={search_window.open}
                        loads_appearance_controls={overlays_wanted()}
                        left_sidebar_open={sidebars.is_shown("left")}
                        left_sidebar_id={left_sidebar_id}
                        left_toggle_button_ref={(element) => {
                            sidebars.elements.left_toggle_button = element;
                        }}
                        on_toggle_left_sidebar={() => {
                            sidebars.toggle("left");
                        }}
                        right_sidebar={
                            show_user_list()
                                ? {
                                      open: sidebars.is_shown("right"),
                                      id: right_sidebar_id,
                                      toggle_button_ref(element) {
                                          sidebars.elements.right_toggle_button = element;
                                      },
                                      on_toggle() {
                                          sidebars.toggle("right");
                                      },
                                  }
                                : undefined
                        }
                    />
                }
            >
                <PhoneBar
                    title={phone_title()}
                    is_only_title={open_overlay() === "you"}
                    narrow={main_narrow() ?? channel_topics_narrow()}
                    view_name={phone_view_name()}
                    search_narrow={main_narrow()}
                    on_search={search_window.open}
                    steps_to_view_before={steps_to_view_before()}
                    can_start_message={
                        has_compose_box() && !state.is_spectator && open_overlay() !== "right"
                    }
                    on_new_message={() => {
                        sidebars.close_overlay();
                        flush();
                        start_message?.();
                    }}
                    on_new_direct_message={
                        open_overlay() === "left" && !state.is_spectator
                            ? new_direct_message
                            : undefined
                    }
                    user_list={
                        show_user_list()
                            ? {
                                  open: sidebars.is_shown("right"),
                                  id: right_sidebar_id,
                                  button_ref(element) {
                                      sidebars.elements.right_toggle_button = element;
                                  },
                                  on_toggle() {
                                      sidebars.toggle("right");
                                  },
                              }
                            : undefined
                    }
                />
            </Show>
            <AppHotkeys narrow={narrow()} view={main_view()} />
            <TooltipLayer />
            <div class="app-body">
                <Show when={open_overlay()}>
                    {(overlay) => (
                        <div
                            class={["sidebar-backdrop", `sidebar-backdrop-${overlay()}`]}
                            onClick={() => {
                                sidebars.close_overlay();
                            }}
                        />
                    )}
                </Show>
                <nav
                    ref={(element) => {
                        sidebars.elements.left_sidebar = element;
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
                            sidebars.close_overlay();
                        }
                    }}
                >
                    <CloseSidebarContext value={sidebars.close_overlay}>
                        <Show
                            when={is_phone()}
                            fallback={
                                <>
                                    <Show when={sidebars.is_hidden("left")}>
                                        <SidebarRail
                                            narrow={sidebar_narrow()}
                                            hash={view_hash()}
                                            on_search={() => {
                                                search_window.open(empty_contents);
                                            }}
                                        />
                                    </Show>
                                    <LeftSidebar narrow={sidebar_narrow()} hash={view_hash()} />
                                </>
                            }
                        >
                            <PhoneChannels
                                narrow={sidebar_narrow()}
                                hash={view_hash()}
                                list={phone_list()}
                                is_open={open_overlay() === "left"}
                                on_list={set_phone_list}
                            />
                        </Show>
                    </CloseSidebarContext>
                </nav>
                <Show when={!is_phone() && sidebars.is_shown("left")}>
                    <SidebarResizeEdge
                        width={sidebar_width}
                        scale={scaled_px(user_font_size_px(state.settings_data))}
                        sidebar_id={left_sidebar_id}
                    />
                </Show>
                <Show when={is_phone() && !state.is_spectator}>
                    <PhoneYou
                        id={you_page_id}
                        open={open_overlay() === "you"}
                        page_ref={(element) => {
                            sidebars.elements.you_page = element;
                        }}
                        on_same_view={() => {
                            sidebars.close_overlay();
                        }}
                        on_organization={() => {
                            gear_menu?.showPopover();
                        }}
                        on_help={() => {
                            help_menu?.showPopover();
                        }}
                    />
                </Show>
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
                        <div class={["main-panes", {"main-panes-split": opens_beside()}]}>
                            <Show when={narrow() === undefined || is_from_inbox()}>
                                <MainView
                                    view={view()}
                                    channel_narrow={channel_topics_narrow()}
                                    previous_narrow={previous_narrow()}
                                    opens_beside={opens_beside()}
                                    open_narrow={is_from_inbox() ? narrow() : undefined}
                                />
                            </Show>
                            <Show when={opens_beside() || narrow() !== undefined}>
                                <ConversationPane
                                    beside_inbox={opens_beside()}
                                    name={conversation_name()}
                                >
                                    <Show when={narrow()} fallback={<NoConversationOpen />}>
                                        {(current_narrow) => (
                                            <ViewErrorBoundary
                                                view_key={`${narrow_key(current_narrow())} ${anchor_message_id() ?? ""}`}
                                                title_is_heading={!is_phone()}
                                            >
                                                <UserListContext
                                                    value={() =>
                                                        show_user_list()
                                                            ? sidebars.open_user_list
                                                            : undefined
                                                    }
                                                >
                                                    <MessageFeed
                                                        narrow={current_narrow()}
                                                        anchor_message_id={anchor_message_id()}
                                                    />
                                                </UserListContext>
                                                <NewMessageAnnouncer narrow={current_narrow()} />
                                            </ViewErrorBoundary>
                                        )}
                                    </Show>
                                </ConversationPane>
                            </Show>
                            {/* One box for every view, so that going to
                                another view keeps the focus in an open
                                message. */}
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
                        </div>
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
                            <Show when={has_shown_user_list()}>
                                <RightSidebar
                                    narrow={narrow() ?? channel_topics_narrow()}
                                    filter_input_ref={(element) => {
                                        sidebars.elements.user_filter_input = element;
                                    }}
                                />
                            </Show>
                        </aside>
                    </Show>
                </div>
            </div>
            <Show when={is_phone()}>
                <PhoneTabs
                    current={current_tab()}
                    shown={phone_title() !== undefined && open_overlay() !== "right"}
                    sidebar_id={left_sidebar_id}
                    you_button_ref={(element) => {
                        sidebars.elements.you_button = element;
                    }}
                    you_page_id={you_page_id}
                    on_you={() => {
                        sidebars.open_overlay("you");
                    }}
                    help_menu_ref={(element) => {
                        help_menu = element;
                    }}
                    gear_menu_ref={(element) => {
                        gear_menu = element;
                    }}
                    loads_appearance_controls={overlays_wanted()}
                    channels_button_ref={(element) => {
                        sidebars.elements.left_toggle_button = element;
                    }}
                    on_channels={() => {
                        sidebars.open_overlay("left");
                    }}
                    on_view={() => {
                        sidebars.close_overlay();
                    }}
                />
            </Show>
            {search_window.view()}
            <DraftSavedNotice />
            <Show when={overlays_wanted()}>
                <OverlayLayer settings={settings} view={view()} />
            </Show>
            <LiveAnnouncer />
        </div>
    );
}
