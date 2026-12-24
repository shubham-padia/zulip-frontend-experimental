// The sections of Inbox that fold away: the direct messages, and each
// folder with its channels.

import "../controls/icon_button.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {channel_name_color, vivid_channel_color} from "../channel_color.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {BellOffIcon, ChannelIcon, ChevronDownIcon} from "../icons.tsx";
import {InboxChannelMenuButton} from "../popovers/inbox_channel_menu_button.tsx";
import {use_app} from "../state/app_context.ts";
import type {FoldKind} from "../tooltips/fold_tooltip.tsx";
import {create_fold_tooltip, fold_label} from "../tooltips/fold_tooltip.tsx";
import {LONG_HOVER_DELAY_MS} from "../tooltips/tooltip.tsx";
import {LazyRows} from "../views/lazy_rows.tsx";
import {MarkAsReadCount, UnreadMentionMarker} from "../views/view_parts.tsx";

import {InboxDirectMessageRowView, InboxTopicRowView} from "./inbox_row.tsx";
import type {InboxChannel, InboxData, InboxFolder} from "./inbox_util.ts";

// The ids of collapsible sections, as the web app's container ids.
export const DM_SECTION_ID = "inbox-dm-header";
export function folder_section_id(folder: InboxFolder["id"]): string {
    if (folder === "pinned") {
        return "inbox-channels-pinned-folder-header";
    }
    if (folder === "other") {
        return "inbox-channels-no-folder-header";
    }
    return `inbox-channel-folder-header-${folder}`;
}
export function channel_section_id(channel_id: number): string {
    return `inbox-stream-header-${channel_id}`;
}

// Which sections are folded away, by id.
export type InboxFolds = {
    is_collapsed: (section_id: string) => boolean;
    toggle: (section_id: string) => void;
};

// The height of a channel's header and the space around it, in rows.
const GROUP_HEADER_ROWS = 1.2;

// A section's rows, which fold away under its header. Folded rows
// are inert, so that neither Tab nor the arrow keys reach them.
function Fold(props: {id: string; collapsed: boolean; children: JSX.Element}): JSX.Element {
    return (
        <div id={props.id} class={["inbox-fold", {"inbox-fold-collapsed": props.collapsed}]}>
            <div class="inbox-fold-inner" inert={props.collapsed}>
                {props.children}
            </div>
        </div>
    );
}

// A heading that folds its rows away, for a folder, a channel or the
// direct messages.
function FoldToggle(props: {
    class: string;
    kind: FoldKind;
    section_id: string;
    collapsed: boolean;
    on_toggle: () => void;
    children: JSX.Element;
}): JSX.Element {
    const {hover_props, FoldTooltip} = create_fold_tooltip({
        delay_ms: LONG_HOVER_DELAY_MS,
        points_at: ".inbox-group-name, .inbox-folder-name",
        label: () => fold_label(props.kind, props.collapsed),
    });
    return (
        <>
            <button
                type="button"
                class={props.class}
                {...hover_props}
                data-nav-col=""
                aria-expanded={props.collapsed ? "false" : "true"}
                aria-controls={`${props.section_id}-rows`}
                onClick={() => {
                    props.on_toggle();
                }}
            >
                {props.children}
            </button>
            <FoldTooltip />
        </>
    );
}

// As in the web app, the heading of a folder or of the direct messages
// counts what it hides, only while it is collapsed.
function CollapsedUnreads(props: {
    collapsed: boolean;
    unread_count: number;
    has_unread_mention: boolean;
}): JSX.Element {
    return (
        <Show when={props.collapsed && props.unread_count > 0}>
            <UnreadMentionMarker show={props.has_unread_mention} />
            <span class="view-unread-count view-unread-count-static">{props.unread_count}</span>
        </Show>
    );
}

function GroupHeader(props: {
    folds: InboxFolds;
    section_id: string;
    // A control after the unread count.
    end?: JSX.Element;
    title: string;
    icon?: JSX.Element;
    unread_count: number;
    has_unread_mention: boolean;
    on_mark_as_read?: () => void;
    // A channel's header, which r replies to in that channel.
    channel_id?: number;
    archived?: boolean;
}): JSX.Element {
    return (
        <div class="inbox-group-header" data-nav-row="" data-reply-channel-id={props.channel_id}>
            <FoldToggle
                class="inbox-group-toggle"
                kind={props.channel_id === undefined ? "direct_messages" : "channel"}
                section_id={props.section_id}
                collapsed={props.folds.is_collapsed(props.section_id)}
                on_toggle={() => {
                    props.folds.toggle(props.section_id);
                }}
            >
                {props.icon}
                <span class="inbox-group-name">{props.title}</span>
                <Show when={props.archived}>
                    <i class="inbox-group-archived">({$t({defaultMessage: "archived"})})</i>
                </Show>
            </FoldToggle>
            <Show
                when={props.on_mark_as_read}
                fallback={
                    <CollapsedUnreads
                        collapsed={props.folds.is_collapsed(props.section_id)}
                        unread_count={props.unread_count}
                        has_unread_mention={props.has_unread_mention}
                    />
                }
            >
                {(on_mark_as_read) => (
                    <>
                        <UnreadMentionMarker show={props.has_unread_mention} />
                        <MarkAsReadCount
                            count={props.unread_count}
                            on_mark_as_read={on_mark_as_read()}
                        />
                    </>
                )}
            </Show>
            {props.end}
            <ChevronDownIcon class="inbox-chevron" />
            <Show when={props.channel_id}>
                {(channel_id) => <InboxChannelMenuButton channel_id={channel_id()} />}
            </Show>
        </div>
    );
}

export function InboxDirectMessageSection(props: {
    folds: InboxFolds;
    direct_messages: InboxData["direct_messages"];
    // The key of the conversation that is open beside the list.
    open_key: string | undefined;
}): JSX.Element {
    return (
        <section
            class={[
                "inbox-group",
                "inbox-dm-group",
                {"inbox-group-collapsed": props.folds.is_collapsed(DM_SECTION_ID)},
            ]}
        >
            <GroupHeader
                folds={props.folds}
                section_id={DM_SECTION_ID}
                title={$t({defaultMessage: "Direct messages"})}
                unread_count={props.direct_messages.unread_count}
                has_unread_mention={props.direct_messages.has_unread_mention}
            />
            <Fold id={`${DM_SECTION_ID}-rows`} collapsed={props.folds.is_collapsed(DM_SECTION_ID)}>
                <LazyRows each={props.direct_messages.rows} row_key={(row) => row.key}>
                    {(row) => (
                        <InboxDirectMessageRowView
                            row={row()}
                            is_open={row().key === props.open_key}
                        />
                    )}
                </LazyRows>
            </Fold>
        </section>
    );
}

function ChannelGroup(props: {
    folds: InboxFolds;
    item: InboxChannel;
    open_key: string | undefined;
}): JSX.Element {
    const {state, actions} = use_app();
    const channel = (): InboxChannel["channel"] => props.item.channel;
    const section_id = (): string => channel_section_id(channel().stream_id);
    return (
        <section
            class={[
                "inbox-group",
                "inbox-channel-group",
                {
                    "inbox-group-collapsed": props.folds.is_collapsed(section_id()),
                    "inbox-channel-group-muted": channel().is_muted,
                },
            ]}
            style={{
                "--color-inbox-channel": vivid_channel_color(channel().color),
                "--color-inbox-channel-name-light": channel_name_color(channel().color, "light"),
                "--color-inbox-channel-name-dark": channel_name_color(channel().color, "dark"),
            }}
        >
            <GroupHeader
                folds={props.folds}
                section_id={section_id()}
                channel_id={channel().stream_id}
                title={channel().name}
                archived={channel().is_archived}
                icon={<ChannelIcon class="inbox-group-icon channel-sign" channel={channel()} />}
                unread_count={props.item.unread_count}
                has_unread_mention={props.item.has_unread_mention}
                on_mark_as_read={() => {
                    void report_failure(
                        state,
                        actions.mark_narrow_as_read({
                            kind: "channel",
                            channel_id: channel().stream_id,
                        }),
                    );
                }}
                end={
                    <Show when={channel().is_muted}>
                        <button
                            type="button"
                            class="icon-button icon-button-bar visibility-policy-button inbox-unmute-channel-button"
                            data-nav-col=""
                            aria-label={$t({defaultMessage: "Unmute channel"})}
                            data-tooltip={[
                                $t({defaultMessage: "You have muted this channel."}),
                                $t({defaultMessage: "Click to unmute this channel."}),
                            ].join("\n")}
                            onClick={() => {
                                void report_failure(
                                    state,
                                    actions.set_subscription_property(channel().stream_id, {
                                        property: "is_muted",
                                        value: false,
                                    }),
                                );
                            }}
                        >
                            <BellOffIcon class="icon-button-icon" />
                        </button>
                    </Show>
                }
            />
            <Fold id={`${section_id()}-rows`} collapsed={props.folds.is_collapsed(section_id())}>
                <LazyRows each={props.item.topics} row_key={(row) => row.key}>
                    {(row) => (
                        <InboxTopicRowView
                            row={row()}
                            channel={channel()}
                            is_open={row().key === props.open_key}
                            was_opened={row().unread_count === 0}
                        />
                    )}
                </LazyRows>
            </Fold>
        </section>
    );
}

function folder_title(folder: InboxFolder, is_only_folder: boolean): string {
    if (folder.id === "pinned") {
        return $t({defaultMessage: "Pinned channels"});
    }
    if (folder.name !== undefined) {
        return folder.name;
    }
    return is_only_folder
        ? $t({defaultMessage: "Channels"})
        : $t({defaultMessage: "Other channels"});
}

export function InboxFolderSection(props: {
    folds: InboxFolds;
    folder: InboxFolder;
    // As in the web app, the only folder is just "Channels".
    is_only_folder: boolean;
    open_key: string | undefined;
}): JSX.Element {
    const section_id = (): string => folder_section_id(props.folder.id);
    return (
        <section
            class={[
                "inbox-folder",
                {"inbox-folder-collapsed": props.folds.is_collapsed(section_id())},
            ]}
        >
            <div class="inbox-folder-header" data-nav-row="">
                <FoldToggle
                    class="inbox-folder-toggle"
                    kind="channel_folder"
                    section_id={section_id()}
                    collapsed={props.folds.is_collapsed(section_id())}
                    on_toggle={() => {
                        props.folds.toggle(section_id());
                    }}
                >
                    <span dir="auto" class="inbox-folder-name">
                        {folder_title(props.folder, props.is_only_folder)}
                    </span>
                </FoldToggle>
                <CollapsedUnreads
                    collapsed={props.folds.is_collapsed(section_id())}
                    unread_count={props.folder.unread_count}
                    has_unread_mention={props.folder.has_unread_mention}
                />
                <ChevronDownIcon class="inbox-chevron" />
            </div>
            <Fold id={`${section_id()}-rows`} collapsed={props.folds.is_collapsed(section_id())}>
                <LazyRows
                    each={props.folder.channels}
                    row_key={(item) => item.channel.stream_id}
                    row_height={(item) =>
                        GROUP_HEADER_ROWS +
                        (props.folds.is_collapsed(channel_section_id(item.channel.stream_id))
                            ? 0
                            : item.topics.length)
                    }
                >
                    {(item) => (
                        <ChannelGroup folds={props.folds} item={item()} open_key={props.open_key} />
                    )}
                </LazyRows>
            </Fold>
        </section>
    );
}
