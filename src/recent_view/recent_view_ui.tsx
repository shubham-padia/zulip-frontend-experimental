// Recent conversations: the conversations of the loaded messages,
// newest first, as in zulip/zulip's web/src/recent_view_ui.ts and
// web/templates/recent_view_*.hbs (Apache-2.0).

import "./recent_view.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createEffect, createMemo, createSignal, untrack} from "solid-js";
import * as z from "zod/mini";

import type {FolderFilter} from "../channels/channels_route.ts";
import {folder_filter_name, folder_filter_tooltip} from "../channels/folder_filter.ts";
import {create_clock} from "../clock.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {Button} from "../controls/button.tsx";
import type {ButtonSize} from "../controls/button.tsx";
import {FilterChip} from "../controls/filter_chip.tsx";
import {FilterField} from "../controls/filter_field.tsx";
import {toggle_focused_topic_mute} from "../hotkeys/toggle_topic_mute.ts";
import {$t} from "../i18n.ts";
import {MarkAsUnreadIcon, MessageSquareTextIcon, SearchIcon, navigation_icons} from "../icons.tsx";
import {is_touch_screen} from "../layout/media_query.ts";
import {format_full_time} from "../message_feed/time_format.ts";
import {use_app} from "../state/app_context.ts";
import {load_saved, save} from "../storage/local_storage.ts";
import {EmptyState} from "../views/empty_state.tsx";
import {handle_view_keydown, move_grid_focus} from "../views/grid_navigation.ts";
import {LazyRows} from "../views/lazy_rows.tsx";
import {
    BrowseChannelsStep,
    ClearFilterStep,
    SearchMessagesStep,
    StartConversationStep,
} from "../views/next_steps.tsx";
import {use_view_reply_target} from "../views/reply_target.ts";
import {FolderFilterDropdown, TopicsFilterDropdown} from "../views/view_menu.tsx";
import {create_kept_value, use_first_row_focus, use_view_position} from "../views/view_position.ts";
import {use_view_arrow_focus, use_view_tab_focus} from "../views/view_tab_focus.ts";
import {go_to_focused_channel_topics, topics_filter_schema} from "../views/views_util.ts";

import {RecentLoading} from "./recent_loading.tsx";
import {RecentRow} from "./recent_row.tsx";
import {SortButton, SortHeader} from "./recent_sort.tsx";
import type {RecentViewFilters, RecentViewSort} from "./recent_view_data.ts";
import {
    conversation_passes_filters,
    conversation_unread_count,
    create_recent_conversations,
    get_folder_filter_dropdown_options,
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

// As the web app's defaults: no direct messages, and the
// standard view of topics.
const default_filters: SavedFilters = {
    include_dms: false,
    unread: false,
    participated: false,
    topics: "unmuted_topics",
    folder: "any",
};

const kept_search = create_kept_value("");

// As the web app's headers, each column keeps the direction it was
// last sorted in. All start ascending but the time.
type ColumnSort = {
    column: RecentViewSort["column"];
    directions: Record<RecentViewSort["column"], "ascending" | "descending">;
};

const default_sort: ColumnSort = {
    column: "time",
    directions: {
        channel: "ascending",
        conversation: "ascending",
        unread: "ascending",
        time: "descending",
    },
};

const kept_sort = create_kept_value(default_sort);

export function RecentView(): JSX.Element {
    const {state, actions} = use_app();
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
    const [column_sort, set_column_sort_signal] = createSignal(untrack(() => kept_sort.get(state)));
    function set_column_sort(value: ColumnSort): void {
        kept_sort.set(state, value);
        set_column_sort_signal(value);
    }
    const sort = createMemo((): RecentViewSort => {
        const {column, directions} = column_sort();
        return {column, descending: directions[column] === "descending"};
    });
    // The time that relative times count from, updated each minute.
    const {now} = create_clock(60_000);
    const show_folder_filter = createMemo(() => user_has_folders(state));
    const folder_options = createMemo(() => get_folder_filter_dropdown_options(state));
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
        () => {
            const {column, directions} = column_sort();
            return column === "unread" && !has_visible_unreads() ? directions : undefined;
        },
        (directions) => {
            if (directions !== undefined) {
                set_column_sort({
                    column: "time",
                    directions: {...directions, unread: "ascending", time: "descending"},
                });
            }
        },
    );
    const rows = createMemo(() => sort_recent_conversations(filtered(), sort(), state));

    let view: HTMLDivElement | undefined;

    function update_filters(change: Partial<SavedFilters>): void {
        const next = {...saved(), ...change};
        set_saved(next);
        save(RECENT_VIEW_FILTERS_KEY, next);
    }

    function toggle_sort(column: RecentViewSort["column"]): void {
        const {column: current, directions} = column_sort();
        set_column_sort({
            column,
            directions:
                current === column
                    ? {
                          ...directions,
                          [column]: sort().descending ? "ascending" : "descending",
                      }
                    : directions,
        });
    }

    // A view that failed to load is not known to be empty.
    const nothing_loaded = (): boolean =>
        state.recent_view_history.status === "failed" && all_conversations().length === 0;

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
    use_view_arrow_focus(() => view);
    use_view_reply_target(state, () => view);
    const position = use_view_position({state, name: () => "recent", search, view: () => view});
    // After going back to the row that the user was on, if any.
    use_first_row_focus({
        // As the web app, before the whole history has loaded.
        ready: () => rows().length > 0 || !is_loading(),
        is_composing: () => compose_controller(state).is_open(),
        view: () => view,
    });

    // As in a new organization.
    const has_no_conversations = (): boolean =>
        all_conversations().length === 0 && !is_loading() && !nothing_loaded();

    function change_search(value: string): void {
        kept_search.set(state, value);
        set_search(value);
    }

    // The search first, as the other filters may be the user's usual
    // ones.
    function clear_filters(): void {
        if (search().trim() !== "") {
            change_search("");
            return;
        }
        // A visitor's filters are not saved.
        if (state.is_spectator) {
            set_saved(default_filters);
        } else {
            update_filters(default_filters);
        }
    }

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
        toggle_focused_topic_mute(event, state, actions);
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
            // The click does not also close the compose box.
            event.preventDefault();
            link.focus();
            window.location.assign(link.href);
        }
    }

    const oldest_timestamp = (): number | undefined => {
        const id = state.recent_view_history.oldest_message_id;
        return id === undefined ? undefined : state.messages[id]?.timestamp;
    };

    const retry_button = (size: ButtonSize): JSX.Element => (
        <Button
            variant="secondary"
            size={size}
            onClick={() => {
                void load_history(actions.load_more_recent_view_history);
            }}
        >
            {$t({defaultMessage: "Retry"})}
        </Button>
    );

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
                    <FilterChip
                        data-nav-tool=""
                        icon={navigation_icons.direct_message}
                        label={$t({defaultMessage: "Include DMs"})}
                        is_on={saved().include_dms}
                        disabled={state.is_spectator}
                        onClick={() => {
                            update_filters({include_dms: !saved().include_dms});
                        }}
                    />
                    <FilterChip
                        data-nav-tool=""
                        icon={MarkAsUnreadIcon}
                        label={$t({defaultMessage: "Unread"})}
                        is_on={saved().unread}
                        disabled={state.is_spectator}
                        onClick={() => {
                            update_filters({unread: !saved().unread});
                        }}
                    />
                    <FilterChip
                        data-nav-tool=""
                        icon={MessageSquareTextIcon}
                        label={$t({defaultMessage: "Participated"})}
                        is_on={saved().participated}
                        disabled={state.is_spectator}
                        onClick={() => {
                            update_filters({participated: !saved().participated});
                        }}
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
                            tooltip={folder_filter_tooltip(state, folder())}
                            options={folder_options().map((value) => ({
                                value,
                                label: folder_filter_name(state, value),
                                italic: typeof value === "string",
                            }))}
                            on_change={(value) => {
                                update_filters({folder: value});
                            }}
                        />
                    </Show>
                    <FilterField
                        value={search()}
                        placeholder={
                            is_touch_screen()
                                ? $t({defaultMessage: "Filter topics"})
                                : $t({defaultMessage: "Filter topics (t)"})
                        }
                        label={$t({defaultMessage: "Filter topics"})}
                        keeps_text_on_escape
                        on_input={change_search}
                    />
                </div>
                <div
                    class={["recent-table", {"is-empty": has_no_conversations()}]}
                    role="table"
                    aria-label={$t({defaultMessage: "Recent conversations"})}
                    aria-rowcount={rows().length + 1}
                    onClick={open_clicked_conversation}
                >
                    <div class="recent-head recent-grid" role="row" aria-rowindex={1}>
                        <SortHeader column="channel" sort={sort()} on_toggle={toggle_sort} />
                        <SortHeader column="conversation" sort={sort()} on_toggle={toggle_sort}>
                            <Show when={has_visible_unreads()}>
                                <SortButton column="unread" sort={sort()} on_toggle={toggle_sort} />
                            </Show>
                        </SortHeader>
                        <div class="recent-cell recent-cell-participants" role="columnheader">
                            {$t({defaultMessage: "Participants"})}
                        </div>
                        <SortHeader column="time" sort={sort()} on_toggle={toggle_sort} />
                        <div class="recent-cell recent-cell-actions" role="columnheader">
                            <span class="visually-hidden">
                                {$t({defaultMessage: "Topic actions"})}
                            </span>
                        </div>
                    </div>
                    <LazyRows each={rows()} row_key={(conversation) => conversation.key}>
                        {(conversation, index) => (
                            <RecentRow conversation={conversation()} index={index()} now={now()} />
                        )}
                    </LazyRows>
                </div>
                <Show when={rows().length === 0 && !is_loading() && !nothing_loaded()}>
                    <Show
                        when={all_conversations().length === 0}
                        fallback={
                            <EmptyState
                                icon={SearchIcon}
                                title={$t({defaultMessage: "No conversations match your filters."})}
                            >
                                <Show when={search().trim() !== ""}>
                                    <SearchMessagesStep query={search()} />
                                </Show>
                                <ClearFilterStep on_click={clear_filters} />
                            </EmptyState>
                        }
                    >
                        <EmptyState
                            icon={navigation_icons.recent}
                            title={$t({defaultMessage: "No conversations."})}
                        >
                            <StartConversationStep
                                message_type="channel"
                                trigger="new_conversation"
                                keep_composebox_empty
                            />
                            <BrowseChannelsStep />
                        </EmptyState>
                    </Show>
                </Show>
                <Show when={rows().length === 0 && is_loading()}>
                    <RecentLoading />
                </Show>
                <div class="recent-load-more" aria-live="polite">
                    <Switch>
                        <Match when={is_loading()}>
                            <p
                                class={[
                                    "recent-load-more-text",
                                    {"visually-hidden": rows().length === 0},
                                ]}
                            >
                                {$t({defaultMessage: "Loading…"})}
                            </p>
                        </Match>
                        <Match when={state.recent_view_history.status === "failed"}>
                            <Show
                                when={rows().length > 0}
                                fallback={
                                    <EmptyState
                                        icon={navigation_icons.recent}
                                        title={$t({
                                            defaultMessage: "Could not load conversations.",
                                        })}
                                    >
                                        {retry_button("normal")}
                                    </EmptyState>
                                }
                            >
                                <p class="recent-load-more-text">
                                    {$t({defaultMessage: "Could not load conversations."})}
                                </p>
                                {retry_button("small")}
                            </Show>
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
