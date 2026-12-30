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
import type {PopoverFrame} from "./popover.tsx";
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
    const frame: PopoverFrame = {
        // Where the popover is now, as its anchor may have been drawn
        // again.
        get anchor() {
            return open_popover_anchor() ?? request.anchor;
        },
        placement: request.placement,
        on_close: close_popover,
    };
    switch (request.kind) {
        case "channel":
            return (
                <ChannelPopover
                    {...frame}
                    channel_id={request.channel_id}
                    context={request.context}
                />
            );
        case "channel_card":
            return <ChannelCard {...frame} channel_id={request.channel_id} />;
        case "buddy_list_menu":
            return <BuddyListPopover {...frame} />;
        case "view":
            return <ViewPopover {...frame} view={request.view} />;
        case "more_views":
            return (
                <MoreViewsPopover
                    {...frame}
                    condensed={request.condensed}
                    in_home_view={request.in_home_view}
                />
            );
        case "left_sidebar_menu":
            return (
                <LeftSidebarMenuPopover {...frame} set_all_collapsed={request.set_all_collapsed} />
            );
        case "channel_folder":
            return <ChannelFolderPopover {...frame} folder_id={request.folder_id} />;
        case "add_channels":
            return <AddChannelsPopover {...frame} />;
        case "topic_links":
            return (
                <TopicLinksPopover
                    {...frame}
                    channel_id={request.channel_id}
                    topic={request.topic}
                />
            );
        case "playground_links":
            return <PlaygroundLinksPopover {...frame} links={request.links} />;
        case "topic":
            return (
                <TopicPopover {...frame} channel_id={request.channel_id} topic={request.topic} />
            );
        case "user_group":
            return (
                <UserGroupPopover
                    {...frame}
                    group_id={request.group_id}
                    message_id={request.message_id}
                />
            );
        case "scroll_to_time":
            return (
                <ScrollToTimePopover
                    {...frame}
                    narrow={request.narrow}
                    timestamp={request.timestamp}
                />
            );
    }
    return (
        <UserCard
            {...frame}
            user_id={request.user_id}
            message_id={request.message_id}
            on_show_user={(user_id) => {
                replace_popover({
                    kind: "user_card",
                    user_id,
                    anchor: frame.anchor,
                    placement: request.placement,
                });
            }}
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
