// Inbox: the conversations with unread messages, as in zulip/zulip's
// web/src/inbox_ui.ts and web/templates/inbox_view/ (Apache-2.0).

import "./inbox.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, onSettled, untrack} from "solid-js";
import * as z from "zod/mini";

import {vivid_channel_color} from "../channel_color.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {toggle_topic_mute} from "../hotkeys/toggle_topic_mute.ts";
import {$t, $t_parts} from "../i18n.ts";
import {
    BellOffIcon,
    ChannelIcon,
    ChevronDownIcon,
    DirectMessageIcon,
    InboxIcon,
    SearchIcon,
    UsersIcon,
} from "../icons.tsx";
import {MutedSenderAvatar} from "../message_feed/muted_messages.tsx";
import {is_user_muted} from "../muted_users.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_permalink_hash, narrow_to_hash} from "../narrow_url.ts";
import {InboxChannelMenuButton} from "../popovers/inbox_channel_menu_button.tsx";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {User} from "../state/types.ts";
import {load_saved, save} from "../storage/local_storage.ts";
import type {FoldKind} from "../tooltips/fold_tooltip.tsx";
import {create_fold_tooltip, fold_label} from "../tooltips/fold_tooltip.tsx";
import {LONG_HOVER_DELAY_MS} from "../tooltips/tooltip.tsx";
import {topic_display_name} from "../topics.ts";
import {user_avatar_url} from "../typeahead/person_typeahead_item.tsx";
import {RecipientNames} from "../user_status/recipient_names.tsx";
import {EmptyState} from "../views/empty_state.tsx";
import {focus_first_row, grid_key_of, handle_view_keydown} from "../views/grid_navigation.ts";
import {LazyRows} from "../views/lazy_rows.tsx";
import {track_reply_target, view_reply_target} from "../views/reply_target.ts";
import {TopicsFilterDropdown, VisibilityPolicyButton} from "../views/view_menu.tsx";
import {
    MarkAsReadCount,
    TopicMenuButton,
    UnreadMentionMarker,
    ViewSearch,
} from "../views/view_parts.tsx";
import {create_kept_value, use_view_position} from "../views/view_position.ts";
import {use_view_tab_focus} from "../views/view_tab_focus.ts";
import type {TopicsFilter} from "../views/views_util.ts";
import {go_to_focused_channel_topics, topics_filter_schema} from "../views/views_util.ts";

import type {
    InboxChannel,
    InboxDirectMessageRow,
    InboxFolder,
    InboxTopicRow,
} from "./inbox_util.ts";
import {get_inbox_data} from "./inbox_util.ts";

export const INBOX_FILTER_KEY = "zulip_new_frontend.inbox_filter";
export const INBOX_COLLAPSED_KEY = "zulip_new_frontend.inbox_collapsed_containers";

const kept_search = create_kept_value("");

// The ids of collapsible sections, as the web app's container ids.
const DM_SECTION_ID = "inbox-dm-header";
function folder_section_id(folder: InboxFolder["id"]): string {
    if (folder === "pinned") {
        return "inbox-channels-pinned-folder-header";
    }
    if (folder === "other") {
        return "inbox-channels-no-folder-header";
    }
    return `inbox-channel-folder-header-${folder}`;
}
function channel_section_id(channel_id: number): string {
    return `inbox-stream-header-${channel_id}`;
}

// The height of a channel's header and the space around it, in rows.
const GROUP_HEADER_ROWS = 1.4;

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

// A topic's row, in a channel's group or in the Inbox view of one
// channel.
export function InboxTopicRowView(props: {
    row: InboxTopicRow;
    channel_muted: boolean;
    // As in the web app, an archived channel's topics have no
    // visibility button.
    channel_archived?: boolean;
}): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    const muted = (): boolean => props.row.visibility_policy === "muted";
    const narrow = (): Narrow => ({
        kind: "topic",
        channel_id: props.row.channel_id,
        topic: props.row.topic,
    });
    return (
        <div
            class={["inbox-row", {"inbox-row-muted": muted()}]}
            data-nav-row=""
            data-channel-id={props.row.channel_id}
            data-topic={props.row.topic}
        >
            <a
                class="inbox-row-link"
                data-nav-col=""
                href={narrow_permalink_hash(narrow(), props.row.latest_message_id, url_context)}
            >
                <span
                    dir="auto"
                    class={[
                        "inbox-row-name",
                        {"inbox-row-name-empty-topic": props.row.topic === ""},
                    ]}
                >
                    {topic_display_name(props.row.topic, state.realm)}
                </span>
            </a>
            <UnreadMentionMarker show={props.row.has_unread_mention} />
            <MarkAsReadCount
                count={props.row.unread_count}
                muted={muted()}
                on_mark_as_read={() => {
                    void report_failure(state, actions.mark_narrow_as_read(narrow()));
                }}
            />
            <Show
                when={!props.channel_archived}
                fallback={<span class="inbox-row-visibility-spacer" />}
            >
                <VisibilityPolicyButton
                    policy={props.row.visibility_policy}
                    channel_muted={props.channel_muted}
                    on_change={(policy) => {
                        void report_failure(
                            state,
                            actions.set_topic_visibility_policy(
                                props.row.channel_id,
                                props.row.topic,
                                policy,
                            ),
                        );
                    }}
                />
            </Show>
            <TopicMenuButton channel_id={props.row.channel_id} topic={props.row.topic} />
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
        chevron_selector: ".inbox-chevron",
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
                <ChevronDownIcon class="inbox-chevron" />
                {props.children}
            </button>
            <FoldTooltip />
        </>
    );
}

// The page of Inbox, and of its view of one channel, with their
// keyboard navigation.
export function InboxPage(props: {
    children: JSX.Element;
    // What the view's search holds.
    search: string;
    // For the view of one channel.
    channel_id?: number;
}): JSX.Element {
    const {state, actions} = use_app();
    let view: HTMLDivElement | undefined;

    function on_keydown(event: KeyboardEvent): void {
        // As in the web app, up from the first row goes to the filter.
        if (
            view === undefined ||
            handle_view_keydown(event, view, {
                up_to: ".topics-filter-button",
                last_row: position.last_row,
            })
        ) {
            return;
        }
        // In the view of one channel, Y focuses the search instead.
        if (props.channel_id === undefined && go_to_focused_channel_topics(event, state)) {
            return;
        }
        // Shift+M toggles the focused topic's visibility, as the web
        // app's toggle_topic_visibility_policy hotkey.
        const target = event.target;
        if (
            event.key !== "M" ||
            !event.shiftKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey ||
            !(target instanceof HTMLElement)
        ) {
            return;
        }
        const row = target.closest<HTMLElement>("[data-channel-id][data-topic]");
        const channel_id = Number(row?.dataset["channelId"]);
        const topic = row?.dataset["topic"];
        if (topic === undefined || state.channels[channel_id] === undefined) {
            return;
        }
        event.preventDefault();
        void toggle_topic_mute(state, actions, channel_id, topic);
    }

    // With nothing focused, as when the view opens, the arrow keys
    // and Tab start at the first row.
    use_view_tab_focus(() => view, "stay");
    const position = use_view_position({
        state,
        name: () => (props.channel_id === undefined ? "inbox" : `channel:${props.channel_id}`),
        search: () => props.search,
        view: () => view,
    });
    onSettled(() => {
        const reply_target = view_reply_target(state);
        const owner = reply_target.take();
        const stop_tracking = view === undefined ? undefined : track_reply_target(state, view);
        const on_document_keydown = (event: KeyboardEvent): void => {
            const key = grid_key_of(event);
            if (
                view !== undefined &&
                event.target === document.body &&
                (key === "down" || key === "up")
            ) {
                event.preventDefault();
                // As the web app, skip the headers to the first
                // conversation.
                focus_first_row(view, ".inbox-row");
            }
        };
        document.addEventListener("keydown", on_document_keydown);
        return () => {
            document.removeEventListener("keydown", on_document_keydown);
            stop_tracking?.();
            reply_target.give_up(owner);
        };
    });

    return (
        <div
            ref={(element) => {
                view = element;
            }}
            class="view-page inbox-view"
            data-lazy-scroller=""
            onKeyDown={on_keydown}
        >
            <div class="view-page-content">{props.children}</div>
        </div>
    );
}

export function InboxView(): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    const [filter, set_filter] = createSignal<TopicsFilter>(
        load_saved(INBOX_FILTER_KEY, topics_filter_schema) ?? "unmuted_topics",
    );
    // As in the web app, the search stays while the user is in other
    // views.
    const [search, set_search] = createSignal(untrack(() => kept_search.get(state)));
    const [collapsed, set_collapsed] = createSignal<ReadonlySet<string>>(
        new Set(load_saved(INBOX_COLLAPSED_KEY, z.array(z.string()))),
    );
    const data = createMemo(() => get_inbox_data(state, filter(), search()));
    const is_empty = (): boolean =>
        data().direct_messages.rows.length === 0 && data().folders.length === 0;

    function change_search(value: string): void {
        kept_search.set(state, value);
        set_search(value);
    }

    const is_collapsed = (id: string): boolean => collapsed().has(id);
    function toggle(id: string): void {
        const next = new Set(collapsed());
        if (!next.delete(id)) {
            next.add(id);
        }
        set_collapsed(next);
        save(INBOX_COLLAPSED_KEY, [...next]);
    }

    // As the web app's should_show_all_folders_collapsed_note: every
    // section with unread conversations is folded away, by its own
    // header, its folder's or each of its channels'.
    const everything_collapsed = (): boolean => {
        const has_direct_messages = data().direct_messages.rows.length > 0;
        if (has_direct_messages && !is_collapsed(DM_SECTION_ID)) {
            return false;
        }
        if (data().folders.length === 0) {
            return has_direct_messages;
        }
        return data().folders.every(
            (folder) =>
                is_collapsed(folder_section_id(folder.id)) ||
                folder.channels.every((item) =>
                    is_collapsed(channel_section_id(item.channel.stream_id)),
                ),
        );
    };

    // As expand_all_folders_and_channels: unfolds the sections that
    // are shown, keeping those the filters hide as they are.
    function expand_all(): void {
        const next = new Set(collapsed());
        next.delete(DM_SECTION_ID);
        for (const folder of data().folders) {
            next.delete(folder_section_id(folder.id));
            for (const item of folder.channels) {
                next.delete(channel_section_id(item.channel.stream_id));
            }
        }
        set_collapsed(next);
        save(INBOX_COLLAPSED_KEY, [...next]);
    }

    function change_filter(new_filter: TopicsFilter): void {
        set_filter(new_filter);
        save(INBOX_FILTER_KEY, new_filter);
    }

    function mark_as_read(narrow: Narrow): void {
        void report_failure(state, actions.mark_narrow_as_read(narrow));
    }

    function unmute_channel(channel_id: number): void {
        void report_failure(
            state,
            actions.set_subscription_property(channel_id, {
                property: "is_muted",
                value: false,
            }),
        );
    }

    function recent_link(parts: (string | JSX.Element)[]): JSX.Element {
        return (
            <a class="empty-state-link" href="#recent">
                {parts}
            </a>
        );
    }

    // As Frosted: the other participant's picture, or a group icon.
    function DirectMessageAvatar(icon_props: {user_ids: number[]}): JSX.Element {
        const user = (): User | undefined =>
            icon_props.user_ids.length === 1 ? state.users[icon_props.user_ids[0]!] : undefined;
        return (
            <Show
                when={user()}
                fallback={<UsersIcon class="inbox-dm-avatar inbox-dm-group-icon" />}
            >
                {(found) => (
                    <Show
                        when={!is_user_muted(state, found().user_id)}
                        fallback={<MutedSenderAvatar class="inbox-dm-avatar" />}
                    >
                        <img
                            class="inbox-dm-avatar"
                            src={user_avatar_url(found())}
                            alt=""
                            loading="lazy"
                        />
                    </Show>
                )}
            </Show>
        );
    }

    function DirectMessageRow(row_props: {row: InboxDirectMessageRow}): JSX.Element {
        return (
            <div
                class="inbox-row"
                data-nav-row=""
                data-user-ids={row_props.row.user_ids.join(",")}
                data-last-message-id={row_props.row.latest_message_id}
            >
                <a
                    class="inbox-row-link"
                    data-nav-col=""
                    href={narrow_to_hash(
                        {kind: "dm", user_ids: row_props.row.user_ids},
                        url_context,
                    )}
                >
                    <DirectMessageAvatar user_ids={row_props.row.user_ids} />
                    <span dir="auto" class="inbox-row-name">
                        <RecipientNames user_ids={row_props.row.user_ids} />
                    </span>
                </a>
                <UnreadMentionMarker show={row_props.row.has_unread_mention} />
                <MarkAsReadCount
                    count={row_props.row.unread_count}
                    on_mark_as_read={() => {
                        mark_as_read({kind: "dm", user_ids: row_props.row.user_ids});
                    }}
                />
            </div>
        );
    }

    function GroupHeader(header_props: {
        section_id: string;
        // A control after the unread count.
        end?: JSX.Element;
        title: string;
        icon: JSX.Element;
        unread_count: number;
        has_unread_mention: boolean;
        on_mark_as_read?: () => void;
        // A channel's header, which r replies to in that channel.
        channel_id?: number;
        archived?: boolean;
    }): JSX.Element {
        return (
            <div
                class="inbox-group-header"
                data-nav-row=""
                data-reply-channel-id={header_props.channel_id}
            >
                <FoldToggle
                    class="inbox-group-toggle"
                    kind={header_props.channel_id === undefined ? "direct_messages" : "channel"}
                    section_id={header_props.section_id}
                    collapsed={is_collapsed(header_props.section_id)}
                    on_toggle={() => {
                        toggle(header_props.section_id);
                    }}
                >
                    {header_props.icon}
                    <span class="inbox-group-name">{header_props.title}</span>
                    <Show when={header_props.archived}>
                        <i class="inbox-group-archived">({$t({defaultMessage: "archived"})})</i>
                    </Show>
                </FoldToggle>
                <UnreadMentionMarker show={header_props.has_unread_mention} />
                <Show
                    when={header_props.on_mark_as_read}
                    fallback={
                        <span class="view-unread-count view-unread-count-static">
                            {header_props.unread_count}
                        </span>
                    }
                >
                    {(on_mark_as_read) => (
                        <MarkAsReadCount
                            count={header_props.unread_count}
                            on_mark_as_read={on_mark_as_read()}
                        />
                    )}
                </Show>
                {header_props.end}
                <Show when={header_props.channel_id}>
                    {(channel_id) => <InboxChannelMenuButton channel_id={channel_id()} />}
                </Show>
            </div>
        );
    }

    function ChannelGroup(group_props: {item: InboxChannel}): JSX.Element {
        const channel = (): InboxChannel["channel"] => group_props.item.channel;
        const section_id = (): string => channel_section_id(channel().stream_id);
        return (
            <section
                class={[
                    "inbox-group",
                    "inbox-channel-group",
                    {
                        "inbox-group-collapsed": is_collapsed(section_id()),
                        "inbox-channel-group-muted": channel().is_muted,
                    },
                ]}
                style={{"--color-inbox-channel": vivid_channel_color(channel().color)}}
            >
                <GroupHeader
                    section_id={section_id()}
                    channel_id={channel().stream_id}
                    title={channel().name}
                    archived={channel().is_archived}
                    icon={<ChannelIcon class="inbox-group-icon" channel={channel()} />}
                    unread_count={group_props.item.unread_count}
                    has_unread_mention={group_props.item.has_unread_mention}
                    on_mark_as_read={() => {
                        mark_as_read({kind: "channel", channel_id: channel().stream_id});
                    }}
                    end={
                        <Show when={channel().is_muted}>
                            <button
                                type="button"
                                class="visibility-policy-button inbox-unmute-channel-button"
                                data-nav-col=""
                                aria-label={$t({defaultMessage: "Unmute channel"})}
                                data-tooltip={[
                                    $t({defaultMessage: "You have muted this channel."}),
                                    $t({defaultMessage: "Click to unmute this channel."}),
                                ].join("\n")}
                                onClick={() => {
                                    unmute_channel(channel().stream_id);
                                }}
                            >
                                <BellOffIcon class="app-icon" />
                            </button>
                        </Show>
                    }
                />
                <Fold id={`${section_id()}-rows`} collapsed={is_collapsed(section_id())}>
                    <LazyRows each={group_props.item.topics} row_key={(row) => row.key}>
                        {(row) => (
                            <InboxTopicRowView
                                row={row()}
                                channel_muted={channel().is_muted}
                                channel_archived={channel().is_archived}
                            />
                        )}
                    </LazyRows>
                </Fold>
            </section>
        );
    }

    function folder_title(folder: InboxFolder): string {
        if (folder.id === "pinned") {
            return $t({defaultMessage: "Pinned channels"});
        }
        if (folder.name !== undefined) {
            return folder.name;
        }
        // As in the web app, the only folder is just "Channels".
        return data().folders.length > 1
            ? $t({defaultMessage: "Other channels"})
            : $t({defaultMessage: "Channels"});
    }

    function Folder(folder_props: {folder: InboxFolder}): JSX.Element {
        const section_id = (): string => folder_section_id(folder_props.folder.id);
        return (
            <section
                class={["inbox-folder", {"inbox-folder-collapsed": is_collapsed(section_id())}]}
            >
                <div class="inbox-folder-header" data-nav-row="">
                    <FoldToggle
                        class="inbox-folder-toggle"
                        kind="channel_folder"
                        section_id={section_id()}
                        collapsed={is_collapsed(section_id())}
                        on_toggle={() => {
                            toggle(section_id());
                        }}
                    >
                        <span dir="auto" class="inbox-folder-name">
                            {folder_title(folder_props.folder)}
                        </span>
                    </FoldToggle>
                    <UnreadMentionMarker show={folder_props.folder.has_unread_mention} />
                    <span class="view-unread-count view-unread-count-static">
                        {folder_props.folder.unread_count}
                    </span>
                </div>
                <Fold id={`${section_id()}-rows`} collapsed={is_collapsed(section_id())}>
                    <LazyRows
                        each={folder_props.folder.channels}
                        row_key={(item) => item.channel.stream_id}
                        row_height={(item) =>
                            GROUP_HEADER_ROWS +
                            (is_collapsed(channel_section_id(item.channel.stream_id))
                                ? 0
                                : item.topics.length)
                        }
                    >
                        {(item) => <ChannelGroup item={item()} />}
                    </LazyRows>
                </Fold>
            </section>
        );
    }

    return (
        <InboxPage search={search()}>
            <div class="view-tools" role="group" aria-label={$t({defaultMessage: "Inbox filters"})}>
                <TopicsFilterDropdown filter={filter()} on_change={change_filter} />
                <ViewSearch
                    value={search()}
                    placeholder={$t({defaultMessage: "Filter"})}
                    label={$t({defaultMessage: "Filter conversations"})}
                    on_input={change_search}
                />
            </div>
            <Show when={is_empty()}>
                <Show
                    when={search() === ""}
                    fallback={
                        <EmptyState
                            icon={<SearchIcon class="app-icon" />}
                            title={$t({defaultMessage: "No conversations match your filters."})}
                        />
                    }
                >
                    <EmptyState
                        icon={<InboxIcon class="app-icon" />}
                        title={$t({
                            defaultMessage: "There are no unread messages in your inbox.",
                        })}
                        description={
                            <Show
                                when={filter() === "followed_topics"}
                                fallback={$t_parts(
                                    {
                                        defaultMessage:
                                            "You might be interested in <z-link>recent conversations</z-link>.",
                                    },
                                    {"z-link": recent_link},
                                )}
                            >
                                {$t_parts(
                                    {
                                        defaultMessage:
                                            "You can <z-link-unfollowed>include topics you don't follow</z-link-unfollowed> or <z-link>view recent conversations</z-link>.",
                                    },
                                    {
                                        "z-link-unfollowed": (parts) => (
                                            <button
                                                type="button"
                                                class="empty-state-link"
                                                onClick={() => {
                                                    change_filter("unmuted_topics");
                                                }}
                                            >
                                                {parts}
                                            </button>
                                        ),
                                        "z-link": recent_link,
                                    },
                                )}
                            </Show>
                        }
                    />
                </Show>
            </Show>
            <Show when={data().direct_messages.rows.length > 0}>
                <section
                    class={[
                        "inbox-group",
                        "inbox-dm-group",
                        {"inbox-group-collapsed": is_collapsed(DM_SECTION_ID)},
                    ]}
                >
                    <GroupHeader
                        section_id={DM_SECTION_ID}
                        title={$t({defaultMessage: "Direct messages"})}
                        icon={<DirectMessageIcon class="inbox-group-icon" />}
                        unread_count={data().direct_messages.unread_count}
                        has_unread_mention={data().direct_messages.has_unread_mention}
                    />
                    <Fold id={`${DM_SECTION_ID}-rows`} collapsed={is_collapsed(DM_SECTION_ID)}>
                        <LazyRows each={data().direct_messages.rows} row_key={(row) => row.key}>
                            {(row) => <DirectMessageRow row={row()} />}
                        </LazyRows>
                    </Fold>
                </section>
            </Show>
            <For each={data().folders} keyed={(folder) => folder.id}>
                {(folder) => <Folder folder={folder()} />}
            </For>
            <Show when={everything_collapsed()}>
                <div class="inbox-collapsed-note">
                    <p class="inbox-collapsed-note-text">
                        {$t({
                            defaultMessage:
                                "All unread conversations are hidden. Click on a section, folder, or channel to expand it.",
                        })}
                    </p>
                    <button type="button" class="inbox-expand-all-button" onClick={expand_all}>
                        {$t({defaultMessage: "Show all"})}
                    </button>
                </div>
            </Show>
        </InboxPage>
    );
}
