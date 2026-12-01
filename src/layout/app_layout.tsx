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
} from "solid-js";

import {ChannelsOverlay} from "../channels/channels_overlay.tsx";
import {ComposeBox} from "../compose/compose_box.tsx";
import {create_compose_emoji_picker} from "../compose/compose_emoji_picker.tsx";
import {AppHotkeys} from "../hotkeys/app_hotkeys.tsx";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {InboxView} from "../inbox/inbox_ui.tsx";
import {LeftSidebar} from "../left_sidebar/left_sidebar.tsx";
import {MessageFeed} from "../message_feed/message_feed.tsx";
import {PopoverLayer} from "../popovers/popover_layer.tsx";
import {RecentView} from "../recent_view/recent_view_ui.tsx";
import {RightSidebar} from "../right_sidebar/right_sidebar.tsx";
import {create_narrow_route} from "../routing/narrow_route.ts";
import {use_app} from "../state/app_context.ts";
import type {HiddenSidebars} from "../storage/sidebar_storage.ts";
import {load_hidden_sidebars, save_hidden_sidebars} from "../storage/sidebar_storage.ts";
import type {ViewKind} from "../views/view_title.tsx";
import {ViewTitle, view_document_title} from "../views/view_title.tsx";

import {create_media_query} from "./media_query.ts";
import {narrow_document_title} from "./narrow_title.tsx";
import {Navbar} from "./navbar.tsx";

// Which sidebar is open as an overlay, on screens too narrow to show
// it as a column. Opening one closes the other.
type OpenOverlay = "left" | "right" | undefined;

// The logged-in app: the navbar on top, then three columns: the left
// sidebar, the message sheet with the compose box below it, and the
// user list.
export function AppLayout(): JSX.Element {
    const {state} = use_app();
    const route = create_narrow_route(state);
    const narrow = createMemo(() => {
        const current = route();
        return current.kind === "narrow" ? current.narrow : undefined;
    });
    const anchor_message_id = createMemo(() => {
        const current = route();
        return current.kind === "narrow" ? current.anchor_message_id : undefined;
    });
    // The hash of a view that is not a narrow, such as #inbox, which
    // the left sidebar marks as current.
    const view_hash = createMemo((): string => {
        const current = route();
        if (current.kind === "unsupported") {
            return current.hash;
        }
        return current.kind === "narrow" ? "" : `#${current.kind}`;
    });
    const view = createMemo((): ViewKind | undefined => {
        const kind = route().kind;
        return kind === "inbox" || kind === "recent" ? kind : undefined;
    });
    const emoji_picker = create_compose_emoji_picker();
    const left_sidebar_id = createUniqueId();
    const right_sidebar_id = createUniqueId();
    createEffect(
        () => {
            const current_view = view();
            return current_view === undefined
                ? narrow_document_title(narrow(), state)
                : view_document_title(current_view, state);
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
    const left_sidebar_is_column = create_media_query("(width >= 768px)");
    const right_sidebar_is_column = create_media_query("(width >= 1200px)");
    const [hidden_sidebars, set_hidden_sidebars] =
        createSignal<HiddenSidebars>(load_hidden_sidebars());
    const toggle_hidden_sidebar = (sidebar: keyof HiddenSidebars): void => {
        const hidden = {...hidden_sidebars(), [sidebar]: !hidden_sidebars()[sidebar]};
        set_hidden_sidebars(hidden);
        save_hidden_sidebars(hidden);
    };

    // On narrow screens the sidebars are overlays, closed until a
    // navbar button opens one.
    const [open_overlay, set_open_overlay] = createSignal<OpenOverlay>(undefined);
    let left_sidebar_element: HTMLElement | undefined;
    let left_toggle_button: HTMLButtonElement | undefined;
    let right_toggle_button: HTMLButtonElement | undefined;
    let user_filter_input: HTMLInputElement | undefined;
    const toggle_overlay = (overlay: OpenOverlay): void => {
        set_open_overlay((open) => (open === overlay ? undefined : overlay));
    };
    // A sidebar that becomes a column, as the window widens, is no
    // longer an overlay.
    createEffect(
        () => [left_sidebar_is_column(), right_sidebar_is_column()] as const,
        ([left_is_column, right_is_column]) => {
            const overlay = open_overlay();
            if (
                (overlay === "left" && left_is_column) ||
                (overlay === "right" && right_is_column)
            ) {
                set_open_overlay(undefined);
            }
        },
        {defer: true},
    );
    createEffect(
        () => route(),
        () => {
            set_open_overlay(undefined);
        },
        {defer: true},
    );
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
    // As in the web app, an organization that turned off presence
    // has no user list.
    const show_user_list = (): boolean => !state.realm.realm_presence_disabled;
    // q and w focus the filter of the left sidebar or of the user
    // list, showing the sidebar if it is hidden, as the web app's
    // sidebar_ui.initiate_search and activity_ui.initiate_search.
    function focus_sidebar_filter(sidebar: keyof HiddenSidebars): void {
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
        const filter =
            sidebar === "left"
                ? left_sidebar_element?.querySelector<HTMLInputElement>(
                      ".left-sidebar-filter-input",
                  )
                : user_filter_input;
        filter?.focus();
    }
    use_hotkeys({
        keys: ["Q", "W"],
        priority: hotkey_priority.app,
        run(key) {
            if (key === "W" && !show_user_list()) {
                return false;
            }
            focus_sidebar_filter(key === "Q" ? "left" : "right");
            return true;
        },
    });

    return (
        <div
            class={[
                "app-layout",
                {
                    "app-layout-fluid": state.user_settings.fluid_layout_width,
                    "app-layout-without-user-list": !show_user_list(),
                    "app-layout-left-sidebar-hidden": hidden_sidebars().left,
                    "app-layout-right-sidebar-hidden": hidden_sidebars().right,
                },
            ]}
        >
            <Navbar
                narrow={narrow()}
                view_title={
                    <Show when={view()}>
                        {(current_view) => <ViewTitle view={current_view()} />}
                    </Show>
                }
                left_sidebar_open={
                    left_sidebar_is_column() ? !hidden_sidebars().left : open_overlay() === "left"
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
            <AppHotkeys narrow={narrow()} view={view()} />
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
                    class={["app-left-column", {"app-left-column-open": open_overlay() === "left"}]}
                    aria-label={$t({defaultMessage: "Channels and topics"})}
                >
                    <LeftSidebar narrow={narrow()} hash={view_hash()} />
                </nav>
                <main class="app-main-column">
                    <Show
                        when={narrow()}
                        fallback={
                            <div class="message-sheet">
                                <Switch
                                    fallback={
                                        <div class="unsupported-view">
                                            <p class="unsupported-view-message">
                                                {$t({
                                                    defaultMessage:
                                                        "This view is not available yet.",
                                                })}
                                            </p>
                                            <a class="unsupported-view-link" href="#feed">
                                                {$t({defaultMessage: "Go to combined feed"})}
                                            </a>
                                        </div>
                                    }
                                >
                                    <Match when={view() === "inbox"}>
                                        <InboxView />
                                    </Match>
                                    <Match when={view() === "recent"}>
                                        <RecentView />
                                    </Match>
                                </Switch>
                            </div>
                        }
                    >
                        {(current_narrow) => (
                            <>
                                <div class="message-sheet">
                                    <MessageFeed
                                        narrow={current_narrow()}
                                        anchor_message_id={anchor_message_id()}
                                    />
                                </div>
                                <div class="compose-area">
                                    <ComposeBox
                                        narrow={current_narrow()}
                                        on_emoji_button={emoji_picker.open}
                                    />
                                    {emoji_picker.view()}
                                </div>
                            </>
                        )}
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
                            narrow={narrow()}
                            filter_input_ref={(element) => {
                                user_filter_input = element;
                            }}
                        />
                    </aside>
                </Show>
            </div>
            <ChannelsOverlay />
            <PopoverLayer />
        </div>
    );
}
