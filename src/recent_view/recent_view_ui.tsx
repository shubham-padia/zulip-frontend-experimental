// Recent conversations: the conversations of the loaded messages,
// newest first, as in zulip/zulip's web/src/recent_view_ui.ts and
// web/templates/recent_view_*.hbs (Apache-2.0).

import "./recent_view.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    onSettled,
    untrack,
} from "solid-js";
import * as z from "zod/mini";

import {vivid_channel_color} from "../channel_color.ts";
import type {FolderFilter} from "../channels/channels_route.ts";
import {Button} from "../controls/button.tsx";
import {relative_time_string} from "../dates.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {toggle_topic_mute} from "../hotkeys/toggle_topic_mute.ts";
import {$t, intl} from "../i18n.ts";
import {ChannelIcon, CheckIcon, ClockIcon, DirectMessageIcon, SearchIcon} from "../icons.tsx";
import {MutedSenderAvatar} from "../message_feed/muted_messages.tsx";
import {format_exact_time, format_full_time} from "../message_feed/time_format.ts";
import {is_user_muted} from "../muted_users.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_near_hash, narrow_permalink_hash, narrow_to_hash} from "../narrow_url.ts";
import {get_recipient_names} from "../people.ts";
import {toggle_popover} from "../popovers/popover_state.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {VisibilityPolicy} from "../state/types.ts";
import {get_visibility_policy} from "../state/user_topics.ts";
import {load_saved, save} from "../storage/local_storage.ts";
import {topic_display_name} from "../topics.ts";
import {user_avatar_url} from "../typeahead/person_typeahead_item.tsx";
import {RecipientNames} from "../user_status/recipient_names.tsx";
import {EmptyState} from "../views/empty_state.tsx";
import {
    focus_first_row,
    grid_key_of,
    handle_view_keydown,
    move_grid_focus,
} from "../views/grid_navigation.ts";
import {LazyRows} from "../views/lazy_rows.tsx";
import {track_reply_target, view_reply_target} from "../views/reply_target.ts";
import {
    FolderFilterDropdown,
    TopicsFilterDropdown,
    VisibilityPolicyButton,
} from "../views/view_menu.tsx";
import {
    MarkAsReadCount,
    TopicMenuButton,
    UnreadMentionMarker,
    ViewSearch,
} from "../views/view_parts.tsx";
import {create_kept_value, use_view_position} from "../views/view_position.ts";
import {use_view_tab_focus} from "../views/view_tab_focus.ts";
import {go_to_focused_channel_topics, topics_filter_schema} from "../views/views_util.ts";

import type {
    RecentConversation,
    RecentDirectMessage,
    RecentTopic,
    RecentViewFilters,
    RecentViewSort,
} from "./recent_view_data.ts";
import {
    avatars_of,
    conversation_passes_filters,
    conversation_unread_count,
    create_recent_conversations,
    folder_filter_options,
    other_senders_tooltip,
    sort_recent_conversations,
    user_has_folders,
} from "./recent_view_data.ts";

export const RECENT_VIEW_FILTERS_KEY = "zulip_new_frontend.recent_view_filters";

const saved_filters_schema = z.object({
    include_dms: z.boolean(),
    unread: z.boolean(),
    participated: z.boolean(),
    topics: topics_filter_schema,
    // Saved from this version on.
    folder: z.optional(z.union([z.literal("any"), z.literal("uncategorized"), z.number()])),
});
type SavedFilters = z.infer<typeof saved_filters_schema>;

// As the web app's defaults: direct messages included, and the
// standard view of topics.
const default_filters: SavedFilters = {
    include_dms: true,
    unread: false,
    participated: false,
    topics: "unmuted_topics",
    folder: "any",
};

const kept_search = create_kept_value("");
const kept_sort = create_kept_value<RecentViewSort>({column: "time", descending: true});

type ToggleFilter = "include_dms" | "unread" | "participated";

function sort_label(column: RecentViewSort["column"]): string {
    switch (column) {
        case "channel":
            return $t({defaultMessage: "Channel"});
        case "conversation":
            return $t({defaultMessage: "Conversation"});
        case "unread":
            return $t({defaultMessage: "Sort by unread message count"});
    }
    return $t({defaultMessage: "Time"});
}

export function RecentView(): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    const [saved, set_saved] = createSignal<SavedFilters>(
        // As the web app, someone who logged out finds none of the
        // filters they chose, which a spectator cannot change.
        (untrack(() => state.is_spectator)
            ? undefined
            : load_saved(RECENT_VIEW_FILTERS_KEY, saved_filters_schema)) ?? default_filters,
    );
    // As in the web app, the search and the sort stay while the user is
    // in other views.
    const [search, set_search] = createSignal(untrack(() => kept_search.get(state)));
    const [sort, set_sort_signal] = createSignal(untrack(() => kept_sort.get(state)));
    function set_sort(value: RecentViewSort): void {
        kept_sort.set(state, value);
        set_sort_signal(value);
    }
    // The time that relative times count from, updated each minute.
    const [now, set_now] = createSignal(new Date());
    const show_folder_filter = createMemo(() => user_has_folders(state));
    const folder_options = createMemo(() => folder_filter_options(state));
    // The chosen folder, or any folder once the filter is gone or the
    // folder is no longer an option, such as after it is archived.
    const folder = (): FolderFilter => {
        const chosen = saved().folder ?? "any";
        return show_folder_filter() && folder_options().includes(chosen) ? chosen : "any";
    };
    const filters = (): RecentViewFilters => ({...saved(), folder: folder(), search: search()});

    const all_conversations = create_recent_conversations(state);
    const filtered = createMemo(() =>
        all_conversations().filter((conversation) =>
            conversation_passes_filters(conversation, filters(), state),
        ),
    );
    // As the web app, sorting by unread count is offered only while a
    // listed conversation has unread messages, and otherwise falls
    // back to the default sort by time.
    const has_visible_unreads = createMemo(() =>
        filtered().some((conversation) => conversation_unread_count(conversation, state) > 0),
    );
    createEffect(
        () => sort().column === "unread" && !has_visible_unreads(),
        (fall_back) => {
            if (fall_back) {
                set_sort({column: "time", descending: true});
            }
        },
    );
    const rows = createMemo(() => sort_recent_conversations(filtered(), sort(), state));

    let view: HTMLDivElement | undefined;

    function folder_name(value: FolderFilter): string {
        if (value === "any") {
            return $t({defaultMessage: "Any folder"});
        }
        if (value === "uncategorized") {
            return $t({defaultMessage: "Uncategorized"});
        }
        return state.channel_folders[value]?.name ?? "";
    }

    // As folder_dropdown_widget.get_tooltip_text_for_folder_filter.
    function folder_tooltip(value: FolderFilter): string {
        if (value === "any") {
            return $t({defaultMessage: "Filter by folder"});
        }
        if (value === "uncategorized") {
            return $t({defaultMessage: "Viewing uncategorized channels"});
        }
        return $t(
            {defaultMessage: "Viewing channels in {folder_name}"},
            {folder_name: folder_name(value)},
        );
    }

    function update_filters(change: Partial<SavedFilters>): void {
        const next = {...saved(), ...change};
        set_saved(next);
        save(RECENT_VIEW_FILTERS_KEY, next);
    }

    function toggle_sort(column: RecentViewSort["column"]): void {
        const current = sort();
        set_sort(
            current.column === column
                ? {column, descending: !current.descending}
                : // As the web app, the unread sort starts ascending;
                  // the other columns start with the newest or largest.
                  {column, descending: column !== "unread"},
        );
    }

    // A view that failed to load is not known to be empty.
    const nothing_loaded = (): boolean =>
        state.recent_view_history.status === "failed" && all_conversations().length === 0;

    function run(action: () => Promise<void>): void {
        void report_failure(state, action());
    }

    async function load_history(load: () => Promise<void>): Promise<void> {
        try {
            await load();
        } catch {
            // The end of the list says that it failed.
        }
    }

    // Also before the request starts, so that the view does not first
    // say that there are no conversations.
    const is_loading = (): boolean => {
        const {status} = state.recent_view_history;
        return status === "not_loaded" || status === "loading";
    };

    // Loads the history when the view opens, and again after the
    // state is rebuilt, which resets it.
    createEffect(
        () => state.recent_view_history.status,
        (status) => {
            if (status === "not_loaded") {
                void load_history(actions.load_recent_view_history);
            }
        },
    );

    use_view_tab_focus(() => view, "search");
    const position = use_view_position({state, name: () => "recent", search, view: () => view});

    function change_search(value: string): void {
        kept_search.set(state, value);
        set_search(value);
    }

    onSettled(() => {
        const reply_target = view_reply_target(state);
        const owner = reply_target.take();
        const stop_tracking = view === undefined ? undefined : track_reply_target(state, view);
        const timer = setInterval(() => {
            set_now(new Date());
        }, 60_000);
        const on_document_keydown = (event: KeyboardEvent): void => {
            const key = grid_key_of(event);
            if (
                view !== undefined &&
                event.target === document.body &&
                (key === "down" || key === "up")
            ) {
                event.preventDefault();
                focus_first_row(view);
            }
        };
        document.addEventListener("keydown", on_document_keydown);
        return () => {
            clearInterval(timer);
            document.removeEventListener("keydown", on_document_keydown);
            stop_tracking?.();
            reply_target.give_up(owner);
        };
    });

    // As in the web app, Enter on an unread count goes on to the next
    // row, to read conversations one after another. With only unread
    // ones listed, the row goes, and the next takes its place.
    function mark_as_read_and_move_on(event: KeyboardEvent, container: HTMLElement): boolean {
        const target = event.target;
        if (
            event.key !== "Enter" ||
            saved().unread ||
            !(target instanceof HTMLElement) ||
            !target.matches(".view-unread-count")
        ) {
            return false;
        }
        event.preventDefault();
        target.click();
        move_grid_focus(container, "down");
        return true;
    }

    function on_keydown(event: KeyboardEvent): void {
        if (
            view === undefined ||
            mark_as_read_and_move_on(event, view) ||
            handle_view_keydown(event, view, {last_row: position.last_row}) ||
            go_to_focused_channel_topics(event, state)
        ) {
            return;
        }
        // Shift+M toggles the focused topic's visibility, as the web
        // app's hotkey.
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

    // As in the web app, a click anywhere in a row's channel or
    // conversation cell, outside its links and buttons, opens the
    // conversation.
    function open_clicked_conversation(event: MouseEvent): void {
        const target = event.target;
        if (
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey ||
            !(target instanceof Element) ||
            target.closest("a, button, [popover]") !== null ||
            target.closest(".recent-cell-channel, .recent-cell-conversation") === null
        ) {
            return;
        }
        const link = target
            .closest(".recent-row")
            ?.querySelector<HTMLAnchorElement>(".recent-conversation-link");
        if (link !== null && link !== undefined) {
            link.focus();
            window.location.assign(link.href);
        }
    }

    function FilterChip(chip_props: {filter: ToggleFilter; label: string}): JSX.Element {
        return (
            <button
                type="button"
                class="recent-filter-chip"
                disabled={state.is_spectator}
                data-nav-tool=""
                aria-pressed={saved()[chip_props.filter] ? "true" : "false"}
                onClick={() => {
                    update_filters({[chip_props.filter]: !saved()[chip_props.filter]});
                }}
            >
                <span class="recent-filter-chip-box">
                    <CheckIcon class="recent-filter-chip-check" />
                </span>
                {chip_props.label}
            </button>
        );
    }

    function SortButton(button_props: {column: RecentViewSort["column"]}): JSX.Element {
        const active = (): boolean => sort().column === button_props.column;
        const arrow = (): JSX.Element => (
            <span class="recent-sort-arrow" aria-hidden="true">
                {active() && !sort().descending ? "↑" : "↓"}
            </span>
        );
        // The unread sort is an arrow alone, with its name as a
        // tooltip, as in the web app.
        return (
            <Show
                when={button_props.column === "unread"}
                fallback={
                    <button
                        type="button"
                        class={["recent-sort-button", {"recent-sort-button-active": active()}]}
                        onClick={() => {
                            toggle_sort(button_props.column);
                        }}
                    >
                        {sort_label(button_props.column)}
                        {arrow()}
                    </button>
                }
            >
                <button
                    type="button"
                    class={[
                        "recent-sort-button",
                        "recent-unread-sort-button",
                        {"recent-sort-button-active": active()},
                    ]}
                    aria-label={sort_label("unread")}
                    data-tooltip={sort_label("unread")}
                    onClick={() => {
                        toggle_sort("unread");
                    }}
                >
                    {arrow()}
                </button>
            </Show>
        );
    }

    function SortHeader(header_props: {
        column: RecentViewSort["column"];
        children?: JSX.Element;
    }): JSX.Element {
        const active = (): boolean =>
            sort().column === header_props.column ||
            (header_props.column === "conversation" && sort().column === "unread");
        return (
            <div
                class={["recent-cell", `recent-cell-${header_props.column}`]}
                role="columnheader"
                aria-sort={active() ? (sort().descending ? "descending" : "ascending") : undefined}
            >
                <SortButton column={header_props.column} />
                {header_props.children}
            </div>
        );
    }

    function Avatars(avatar_props: {sender_ids: number[]}): JSX.Element {
        const avatars = (): ReturnType<typeof avatars_of> => avatars_of(avatar_props.sender_ids);
        return (
            <div class="recent-avatars">
                <For each={avatars().shown}>
                    {(sender_id) => (
                        <Show when={state.users[sender_id]}>
                            {(user) => (
                                // As Zulip, a muted user shows a generic
                                // picture and "Muted user".
                                <Show
                                    when={!is_user_muted(state, sender_id)}
                                    fallback={
                                        <MutedSenderAvatar
                                            class="recent-avatar"
                                            label={$t({defaultMessage: "Muted user"})}
                                        />
                                    }
                                >
                                    <img
                                        class="recent-avatar recent-avatar-user"
                                        src={user_avatar_url(user())}
                                        alt={user().full_name}
                                        data-tooltip={user().full_name}
                                        loading="lazy"
                                        onClick={(event) => {
                                            toggle_popover({
                                                kind: "user_card",
                                                user_id: sender_id,
                                                anchor: event.currentTarget,
                                                placement: "bottom-start",
                                            });
                                        }}
                                    />
                                </Show>
                            )}
                        </Show>
                    )}
                </For>
                <Show when={avatars().others.length > 0}>
                    <span
                        class="recent-avatar recent-avatar-others"
                        data-tooltip={other_senders_tooltip(avatars().others, state)}
                    >
                        +{avatars().others.length}
                    </span>
                </Show>
            </div>
        );
    }

    function TopicCells(cell_props: {conversation: RecentTopic}): JSX.Element {
        const channel = createMemo(() => state.channels[cell_props.conversation.channel_id]);
        const policy = (): VisibilityPolicy | undefined =>
            get_visibility_policy(
                state,
                cell_props.conversation.channel_id,
                cell_props.conversation.topic,
            );
        const narrow = (): Narrow => ({
            kind: "topic",
            channel_id: cell_props.conversation.channel_id,
            topic: cell_props.conversation.topic,
        });
        const topic_name = (): string =>
            topic_display_name(cell_props.conversation.topic, state.realm);
        const unread_count = (): number =>
            conversation_unread_count(cell_props.conversation, state);
        const has_mention = (): boolean =>
            Object.keys(state.unread_mention_ids).some((id) => {
                const message = state.unread_channel_messages[Number(id)];
                return (
                    message !== undefined &&
                    message.stream_id === cell_props.conversation.channel_id &&
                    message.topic.toLowerCase() === cell_props.conversation.topic.toLowerCase()
                );
            });
        // The channel's chip, in its column, and in the conversation's
        // cell on narrow screens, where that column is hidden. As in
        // the web app, it is no tab stop; the arrow keys reach it.
        const ChannelChip = (chip_props: {in_column: boolean}): JSX.Element => (
            <Show when={channel()}>
                {(found) => (
                    <a
                        class={[
                            "recent-channel-link",
                            {"recent-narrow-channel-link": !chip_props.in_column},
                        ]}
                        data-nav-col={chip_props.in_column ? "channel" : undefined}
                        tabindex="-1"
                        href={narrow_to_hash(
                            {kind: "channel", channel_id: found().stream_id},
                            url_context,
                        )}
                        style={{
                            "--color-recent-channel": vivid_channel_color(found().color),
                        }}
                    >
                        <ChannelIcon class="recent-channel-icon" channel={found()} />
                        <span
                            class="recent-channel-name"
                            data-tooltip={found().name}
                            data-tooltip-truncated=""
                        >
                            {found().name}
                        </span>
                    </a>
                )}
            </Show>
        );
        return (
            <>
                <div class="recent-cell recent-cell-channel" role="cell">
                    <ChannelChip in_column={true} />
                </div>
                <div class="recent-cell recent-cell-conversation" role="cell">
                    <ChannelChip in_column={false} />
                    <a
                        class="recent-conversation-link"
                        data-nav-col="conversation"
                        data-nav-default=""
                        href={narrow_permalink_hash(
                            narrow(),
                            cell_props.conversation.last_message_id,
                            url_context,
                        )}
                    >
                        <span
                            dir="auto"
                            class={[
                                "recent-conversation-name",
                                {
                                    "recent-conversation-name-empty-topic":
                                        cell_props.conversation.topic === "",
                                },
                            ]}
                            data-tooltip={topic_name()}
                            data-tooltip-truncated=""
                        >
                            {topic_name()}
                        </span>
                    </a>
                    <UnreadMentionMarker show={has_mention()} />
                    <MarkAsReadCount
                        count={unread_count()}
                        muted={policy() === "muted" || channel()?.is_muted === true}
                        on_mark_as_read={() => {
                            run(async () => actions.mark_narrow_as_read(narrow()));
                        }}
                    />
                    <VisibilityPolicyButton
                        policy={policy()}
                        channel={channel()}
                        on_change={(new_policy) => {
                            run(async () =>
                                actions.set_topic_visibility_policy(
                                    cell_props.conversation.channel_id,
                                    cell_props.conversation.topic,
                                    new_policy,
                                ),
                            );
                        }}
                    />
                    <TopicMenuButton
                        channel_id={cell_props.conversation.channel_id}
                        topic={cell_props.conversation.topic}
                    />
                </div>
            </>
        );
    }

    function DirectMessageCells(cell_props: {conversation: RecentDirectMessage}): JSX.Element {
        const narrow = (): Narrow => ({kind: "dm", user_ids: cell_props.conversation.user_ids});
        const names = (): string =>
            intl.formatList(get_recipient_names(cell_props.conversation.user_ids, state));
        const has_mention = (): boolean =>
            Object.keys(state.unread_mention_ids).some(
                (id) =>
                    state.unread_direct_messages[Number(id)] ===
                    cell_props.conversation.user_ids.join(","),
            );
        return (
            <>
                <div class="recent-cell recent-cell-channel" role="cell">
                    <span class="recent-dm-label">
                        <DirectMessageIcon class="recent-channel-icon" />
                        <span class="recent-channel-name">
                            {$t({defaultMessage: "Direct messages"})}
                        </span>
                    </span>
                </div>
                <div class="recent-cell recent-cell-conversation" role="cell">
                    {/* On narrow screens, which hide the column above. */}
                    <DirectMessageIcon class="recent-channel-icon recent-narrow-dm-icon" />
                    <a
                        class="recent-conversation-link"
                        data-nav-col="conversation"
                        data-nav-default=""
                        href={narrow_to_hash(narrow(), url_context)}
                    >
                        <span
                            dir="auto"
                            class="recent-conversation-name"
                            data-tooltip={names()}
                            data-tooltip-truncated=""
                        >
                            <RecipientNames user_ids={cell_props.conversation.user_ids} />
                        </span>
                    </a>
                    <UnreadMentionMarker show={has_mention()} />
                    <MarkAsReadCount
                        count={conversation_unread_count(cell_props.conversation, state)}
                        on_mark_as_read={() => {
                            run(async () => actions.mark_narrow_as_read(narrow()));
                        }}
                    />
                </div>
            </>
        );
    }

    function Row(row_props: {conversation: RecentConversation; index: number}): JSX.Element {
        const unread = (): boolean => conversation_unread_count(row_props.conversation, state) > 0;
        const topic = (): RecentTopic | undefined =>
            row_props.conversation.kind === "topic" ? row_props.conversation : undefined;
        const dm = (): RecentDirectMessage | undefined =>
            row_props.conversation.kind === "dm" ? row_props.conversation : undefined;
        return (
            <div
                class={["recent-row", "recent-grid", {"recent-row-unread": unread()}]}
                role="row"
                // Counting from 1, after the header.
                aria-rowindex={row_props.index + 2}
                data-nav-row=""
                data-channel-id={topic()?.channel_id}
                data-topic={topic()?.topic}
                data-user-ids={dm()?.user_ids.join(",")}
                data-last-message-id={row_props.conversation.last_message_id}
            >
                <Switch>
                    <Match when={topic()}>
                        {(conversation) => <TopicCells conversation={conversation()} />}
                    </Match>
                    <Match when={dm()}>
                        {(conversation) => <DirectMessageCells conversation={conversation()} />}
                    </Match>
                </Switch>
                <div class="recent-cell recent-cell-participants" role="cell">
                    <Avatars sender_ids={row_props.conversation.sender_ids} />
                </div>
                <div
                    class="recent-cell recent-cell-time"
                    role="cell"
                    data-tooltip={format_exact_time(
                        row_props.conversation.last_timestamp,
                        state.user_settings.twenty_four_hour_time,
                    )}
                >
                    <a
                        class="recent-time-link"
                        href={narrow_near_hash(
                            row_props.conversation.kind === "topic"
                                ? {
                                      kind: "topic",
                                      channel_id: row_props.conversation.channel_id,
                                      topic: row_props.conversation.topic,
                                  }
                                : {kind: "dm", user_ids: row_props.conversation.user_ids},
                            row_props.conversation.last_message_id,
                            url_context,
                        )}
                        tabindex="-1"
                    >
                        {relative_time_string(
                            row_props.conversation.last_timestamp,
                            now(),
                            "short",
                        )}
                    </a>
                </div>
            </div>
        );
    }

    const oldest_timestamp = (): number | undefined => {
        const id = state.recent_view_history.oldest_message_id;
        return id === undefined ? undefined : state.messages[id]?.timestamp;
    };

    return (
        <div
            ref={(element) => {
                view = element;
            }}
            class="view-page recent-view"
            data-lazy-scroller=""
            onKeyDown={on_keydown}
        >
            <div class="view-page-content">
                <div
                    class="view-tools"
                    role="group"
                    aria-label={$t({defaultMessage: "Recent conversations filters"})}
                >
                    <FilterChip filter="include_dms" label={$t({defaultMessage: "Include DMs"})} />
                    <FilterChip filter="unread" label={$t({defaultMessage: "Unread"})} />
                    <FilterChip
                        filter="participated"
                        label={$t({defaultMessage: "Participated"})}
                    />
                    <TopicsFilterDropdown
                        filter={saved().topics}
                        on_change={(topics) => {
                            update_filters({topics});
                        }}
                    />
                    <Show when={show_folder_filter()}>
                        <FolderFilterDropdown
                            current={folder()}
                            active={folder() !== "any"}
                            tooltip={folder_tooltip(folder())}
                            options={folder_options().map((value) => ({
                                value,
                                label: folder_name(value),
                                italic: typeof value === "string",
                            }))}
                            on_change={(value) => {
                                update_filters({folder: value});
                            }}
                        />
                    </Show>
                    <ViewSearch
                        value={search()}
                        placeholder={$t({defaultMessage: "Filter topics (t)"})}
                        label={$t({defaultMessage: "Filter conversations"})}
                        on_input={change_search}
                    />
                </div>
                <div
                    class="recent-table"
                    role="table"
                    aria-label={$t({defaultMessage: "Recent conversations"})}
                    aria-rowcount={rows().length + 1}
                    onClick={open_clicked_conversation}
                >
                    <div class="recent-head recent-grid" role="row" aria-rowindex={1}>
                        <SortHeader column="channel" />
                        <SortHeader column="conversation">
                            <Show when={has_visible_unreads()}>
                                <SortButton column="unread" />
                            </Show>
                        </SortHeader>
                        <div class="recent-cell recent-cell-participants" role="columnheader">
                            {$t({defaultMessage: "Participants"})}
                        </div>
                        <SortHeader column="time" />
                    </div>
                    <LazyRows each={rows()} row_key={(conversation) => conversation.key}>
                        {(conversation, index) => (
                            <Row conversation={conversation()} index={index()} />
                        )}
                    </LazyRows>
                </div>
                <Show when={rows().length === 0 && !is_loading() && !nothing_loaded()}>
                    <Show
                        when={all_conversations().length === 0}
                        fallback={
                            <EmptyState
                                icon={<SearchIcon class="app-icon" />}
                                title={$t({defaultMessage: "No conversations match your filters."})}
                            />
                        }
                    >
                        <EmptyState
                            icon={<ClockIcon class="app-icon" />}
                            title={$t({defaultMessage: "No conversations."})}
                        />
                    </Show>
                </Show>
                <div class="recent-load-more" aria-live="polite">
                    <Switch>
                        <Match when={is_loading()}>
                            <p class="recent-load-more-text">{$t({defaultMessage: "Loading…"})}</p>
                        </Match>
                        <Match when={state.recent_view_history.status === "failed"}>
                            <p class="recent-load-more-text">
                                {$t({defaultMessage: "Could not load conversations."})}
                            </p>
                            <Button
                                variant="secondary"
                                size="small"
                                onClick={() => {
                                    void load_history(actions.load_more_recent_view_history);
                                }}
                            >
                                {$t({defaultMessage: "Try again"})}
                            </Button>
                        </Match>
                        <Match
                            when={
                                state.recent_view_history.status === "loaded" &&
                                !state.recent_view_history.found_oldest
                            }
                        >
                            <Show when={oldest_timestamp()}>
                                {(timestamp) => (
                                    <p class="recent-load-more-text">
                                        {$t(
                                            {
                                                defaultMessage:
                                                    "Showing messages since {time_string}.",
                                            },
                                            {
                                                time_string: format_full_time(
                                                    timestamp(),
                                                    state.user_settings.twenty_four_hour_time,
                                                ),
                                            },
                                        )}
                                    </p>
                                )}
                            </Show>
                            <Button
                                variant="secondary"
                                size="small"
                                onClick={() => {
                                    void load_history(actions.load_more_recent_view_history);
                                }}
                            >
                                {$t({defaultMessage: "Load more"})}
                            </Button>
                        </Match>
                    </Switch>
                </div>
            </div>
        </div>
    );
}
