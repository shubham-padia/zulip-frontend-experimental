// The menu of a view in the left sidebar, such as the inbox or the
// starred messages, as zulip/zulip's
// left_sidebar_navigation_area_popovers.ts with its templates
// left_sidebar_inbox_popover.hbs, left_sidebar_recent_view_popover.hbs,
// left_sidebar_all_messages_popover.hbs,
// left_sidebar_starred_messages_popover.hbs and
// left_sidebar_drafts_popover.hbs (Apache-2.0), in the Frosted look.

import "./view_popover.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {compose_drafts} from "../compose/compose_drafts.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t, $t_parts} from "../i18n.ts";
import {
    EyeIcon,
    EyeOffIcon,
    HouseIcon,
    MarkAsReadIcon,
    PinIcon,
    StarIcon,
    TrashIcon,
    UnpinIcon,
} from "../icons.tsx";
import {view_fragment} from "../left_sidebar/navigation_views.ts";
import {use_app} from "../state/app_context.ts";

import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";
import type {SidebarMenuView} from "./popover_state.ts";
import {open_view_confirm} from "./view_confirm_dialog.tsx";
import type {ViewMenuItem} from "./view_popover_data.ts";
import {home_view_of, view_menu_items} from "./view_popover_data.ts";

type IconComponent = (props: {class: string}) => JSX.Element;

export function view_menu_label(view: SidebarMenuView): string {
    switch (view) {
        case "inbox":
            return $t({defaultMessage: "Inbox options"});
        case "recent":
            return $t({defaultMessage: "Recent conversations options"});
        case "combined_feed":
            return $t({defaultMessage: "Combined feed options"});
        case "mentions":
            return $t({defaultMessage: "Mentions options"});
        case "my_reactions":
            return $t({defaultMessage: "Reactions options"});
        case "starred":
            return $t({defaultMessage: "Starred messages options"});
        case "scheduled":
            return $t({defaultMessage: "Scheduled messages options"});
        case "reminders":
            return $t({defaultMessage: "Reminders options"});
    }
    return $t({defaultMessage: "Drafts options"});
}

// "Make <z-highlight>inbox</z-highlight> my home view", with the
// view's name in bold, as in the web app.
function make_home_view_label(view: SidebarMenuView): JSX.Element {
    const highlight = (chunks: (string | JSX.Element)[]): JSX.Element => (
        <b class="popover-menu-item-highlight">{chunks}</b>
    );
    switch (view) {
        case "recent":
            return $t_parts<JSX.Element>(
                {
                    defaultMessage:
                        "Make <z-highlight>recent conversations</z-highlight> my home view",
                },
                {"z-highlight": highlight},
            );
        case "combined_feed":
            return $t_parts<JSX.Element>(
                {defaultMessage: "Make <z-highlight>combined feed</z-highlight> my home view"},
                {"z-highlight": highlight},
            );
    }
    return $t_parts<JSX.Element>(
        {defaultMessage: "Make <z-highlight>inbox</z-highlight> my home view"},
        {"z-highlight": highlight},
    );
}

function item_label(item: ViewMenuItem, view: SidebarMenuView): JSX.Element {
    switch (item) {
        case "mark_all_as_read":
            return $t({defaultMessage: "Mark messages as read"});
        case "hide_unread_count":
            return $t({defaultMessage: "Hide unread counter"});
        case "show_unread_count":
            return $t({defaultMessage: "Show unread counter"});
        case "make_home_view":
            return make_home_view_label(view);
        case "unstar_all":
            return $t({defaultMessage: "Unstar all messages"});
        case "hide_starred_count":
            return $t({defaultMessage: "Hide starred message count"});
        case "show_starred_count":
            return $t({defaultMessage: "Show starred message count"});
        case "pin_view":
            return $t({defaultMessage: "Pin to views"});
        case "unpin_view":
            return $t({defaultMessage: "Move to other views"});
    }
    return $t({defaultMessage: "Delete all drafts"});
}

function item_icon(item: ViewMenuItem): IconComponent {
    switch (item) {
        case "mark_all_as_read":
            return MarkAsReadIcon;
        case "hide_unread_count":
        case "hide_starred_count":
            return EyeOffIcon;
        case "show_unread_count":
        case "show_starred_count":
            return EyeIcon;
        case "make_home_view":
            return HouseIcon;
        case "unstar_all":
            return StarIcon;
        case "pin_view":
            return PinIcon;
        case "unpin_view":
            return UnpinIcon;
    }
    return TrashIcon;
}

export function ViewPopover(props: {
    view: SidebarMenuView;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const drafts = compose_drafts(state);
    const items = createMemo(() => view_menu_items(state, props.view, drafts.count()));
    const anchor_element = (): HTMLElement | undefined =>
        props.anchor instanceof HTMLElement ? props.anchor : undefined;

    function run(item: ViewMenuItem): void {
        switch (item) {
            case "mark_all_as_read":
            case "unstar_all":
            case "delete_all_drafts":
                open_view_confirm(item, anchor_element());
                return;
            case "hide_unread_count":
            case "show_unread_count":
                void report_failure(
                    state,
                    actions.update_view_settings({
                        web_left_sidebar_unreads_count_summary: item === "show_unread_count",
                    }),
                );
                return;
            case "hide_starred_count":
            case "show_starred_count":
                void report_failure(
                    state,
                    actions.update_view_settings({
                        starred_message_counts: item === "show_starred_count",
                    }),
                );
                return;
            case "pin_view":
            case "unpin_view":
                void report_failure(
                    state,
                    actions.set_navigation_view_pinned(
                        view_fragment(props.view),
                        item === "pin_view",
                    ),
                );
                return;
            case "make_home_view": {
                const web_home_view = home_view_of[props.view];
                if (web_home_view !== undefined) {
                    void report_failure(state, actions.update_view_settings({web_home_view}));
                }
            }
        }
    }

    return (
        <Show when={items().length > 0}>
            <Popover
                anchor={props.anchor}
                placement={props.placement}
                label={view_menu_label(props.view)}
                role="menu"
                class="view-popover"
                on_close={props.on_close}
            >
                <For each={items()}>
                    {(item, index) => {
                        const Icon = item_icon(item);
                        return (
                            <>
                                <Show
                                    when={
                                        index() > 0 &&
                                        (item === "pin_view" || item === "unpin_view")
                                    }
                                >
                                    <PopoverMenuSeparator />
                                </Show>
                                <PopoverMenuItem
                                    icon={<Icon class="popover-menu-item-icon" />}
                                    label={item_label(item, props.view)}
                                    on_click={() => {
                                        run(item);
                                    }}
                                />
                            </>
                        );
                    }}
                </For>
            </Popover>
        </Show>
    );
}
