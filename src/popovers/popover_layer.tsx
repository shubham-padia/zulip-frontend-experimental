// Shows the open popover, if any. The app has one layer, so that the
// feed's rows and the sidebars' rows need only open popovers, not
// hold them. The layer also holds the dialog that the topic
// popover's "Move topic" opens, and the dialogs of the views' and
// folders' menus, which outlive their popovers.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {For} from "solid-js";

import {DetachedUploadsDialog} from "../message_actions/detached_uploads_dialog.tsx";

import {BuddyListPopover} from "./buddy_list_popover.tsx";
import {ChannelCard} from "./channel_card.tsx";
import {ChannelPopover} from "./channel_popover.tsx";
import {FolderManageDialog} from "./folder_manage_dialog.tsx";
import {
    AddChannelsPopover,
    ChannelFolderPopover,
    LeftSidebarMenuPopover,
} from "./left_sidebar_menu_popover.tsx";
import {MoreViewsPopover} from "./more_views_popover.tsx";
import {PlaygroundLinksPopover} from "./playground_links_popover.tsx";
import type {PopoverRequest} from "./popover_state.ts";
import {
    close_popover,
    open_popover_anchor,
    open_popover_request,
    replace_popover,
} from "./popover_state.ts";
import {ResolveTopicDialog} from "./resolve_topic_dialog.tsx";
import {ScrollToTimePopover} from "./scroll_to_time_popover.tsx";
import {TopicLinksPopover} from "./topic_links_popover.tsx";
import {TopicMoveDialog} from "./topic_move_dialog.tsx";
import {TopicPopover} from "./topic_popover.tsx";
import {TopicSummaryDialog} from "./topic_summary_dialog.tsx";
import {UserCard} from "./user_card.tsx";
import {UserGroupPopover} from "./user_group_popover.tsx";
import {ViewConfirmDialog} from "./view_confirm_dialog.tsx";
import {ViewPopover} from "./view_popover.tsx";

function render_popover(request: PopoverRequest): JSX.Element {
    // Where the popover is now, as its anchor may have been drawn
    // again.
    const anchor = (): PopoverRequest["anchor"] => open_popover_anchor() ?? request.anchor;
    if (request.kind === "channel") {
        return (
            <ChannelPopover
                channel_id={request.channel_id}
                context={request.context}
                anchor={anchor()}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "channel_card") {
        return (
            <ChannelCard
                channel_id={request.channel_id}
                anchor={anchor()}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "buddy_list_menu") {
        return (
            <BuddyListPopover
                anchor={anchor()}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "view") {
        return (
            <ViewPopover
                view={request.view}
                anchor={anchor()}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "more_views") {
        return (
            <MoreViewsPopover
                condensed={request.condensed}
                in_home_view={request.in_home_view}
                anchor={anchor()}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "left_sidebar_menu") {
        return (
            <LeftSidebarMenuPopover
                set_all_collapsed={request.set_all_collapsed}
                anchor={request.anchor}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "channel_folder") {
        return (
            <ChannelFolderPopover
                folder_id={request.folder_id}
                anchor={request.anchor}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "add_channels") {
        return (
            <AddChannelsPopover
                anchor={request.anchor}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "topic_links") {
        return (
            <TopicLinksPopover
                channel_id={request.channel_id}
                topic={request.topic}
                anchor={anchor()}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "playground_links") {
        return (
            <PlaygroundLinksPopover
                links={request.links}
                anchor={request.anchor}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "topic") {
        return (
            <TopicPopover
                channel_id={request.channel_id}
                topic={request.topic}
                anchor={anchor()}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "user_group") {
        return (
            <UserGroupPopover
                group_id={request.group_id}
                anchor={anchor()}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    if (request.kind === "scroll_to_time") {
        return (
            <ScrollToTimePopover
                narrow={request.narrow}
                timestamp={request.timestamp}
                anchor={anchor()}
                placement={request.placement}
                on_close={close_popover}
            />
        );
    }
    return (
        <UserCard
            user_id={request.user_id}
            message_id={request.message_id}
            anchor={anchor()}
            placement={request.placement}
            on_show_user={(user_id) => {
                replace_popover({
                    kind: "user_card",
                    user_id,
                    anchor: anchor(),
                    placement: request.placement,
                });
            }}
            on_close={close_popover}
        />
    );
}

// While a dialog is open, everything outside it is inert, so what
// opens from inside it is drawn in it.
function render_beside_anchor(request: PopoverRequest): JSX.Element {
    const dialog =
        request.anchor instanceof HTMLElement
            ? (request.anchor.closest("dialog") ?? undefined)
            : undefined;
    return dialog === undefined ? (
        render_popover(request)
    ) : (
        <Portal mount={dialog}>{render_popover(request)}</Portal>
    );
}

export function PopoverLayer(): JSX.Element {
    // A new request draws a new popover, even of the same kind.
    const requests = (): PopoverRequest[] => {
        const request = open_popover_request();
        return request === undefined ? [] : [request];
    };
    return (
        <>
            <For each={requests()}>{(request) => render_beside_anchor(request)}</For>
            <TopicMoveDialog />
            <ResolveTopicDialog />
            <TopicSummaryDialog />
            <ViewConfirmDialog />
            <DetachedUploadsDialog />
            <FolderManageDialog />
        </>
    );
}
