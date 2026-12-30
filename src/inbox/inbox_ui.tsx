// Inbox: the conversations with unread messages, as in zulip/zulip's
// web/src/inbox_ui.ts and web/templates/inbox_view/ (Apache-2.0).

import "../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, untrack} from "solid-js";
import * as z from "zod/mini";

import {FilterField} from "../controls/filter_field.tsx";
import {$t} from "../i18n.ts";
import {MarkAsReadIcon, SearchIcon, navigation_icons} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {pm_lookup_key_from_user_ids} from "../people.ts";
import {open_view_confirm} from "../popovers/view_confirm_dialog.tsx";
import {use_app} from "../state/app_context.ts";
import {load_saved, save} from "../storage/local_storage.ts";
import {topic_key} from "../topics.ts";
import {EmptyState} from "../views/empty_state.tsx";
import {
    BrowseChannelsStep,
    ClearFilterStep,
    CombinedFeedStep,
    NextStepButton,
    RecentConversationsStep,
    SearchMessagesStep,
} from "../views/next_steps.tsx";
import {TopicsFilterDropdown} from "../views/view_menu.tsx";
import {create_kept_value} from "../views/view_position.ts";
import type {TopicsFilter} from "../views/views_util.ts";
import {topics_filter_schema} from "../views/views_util.ts";

import {InboxPage} from "./inbox_page.tsx";
import type {InboxFolds} from "./inbox_sections.tsx";
import {
    DM_SECTION_ID,
    InboxDirectMessageSection,
    InboxFolderSection,
    channel_section_id,
    folder_section_id,
} from "./inbox_sections.tsx";
import {find_unread_row, get_inbox_data, get_unread_rows} from "./inbox_util.ts";
import {create_opened_conversations} from "./opened_conversations.ts";

export const INBOX_FILTER_KEY = "zulip_new_frontend.inbox_filter";
export const INBOX_COLLAPSED_KEY = "zulip_new_frontend.inbox_collapsed_containers";

const kept_search = create_kept_value("");

export function InboxView(props: {
    // Whether a click on a row opens the conversation beside the list.
    opens_beside?: boolean;
    // The conversation that is open, beside the list or in its place.
    open_narrow?: Narrow | undefined;
}): JSX.Element {
    const {state} = use_app();
    const [filter, set_filter] = createSignal<TopicsFilter>(
        load_saved(INBOX_FILTER_KEY, topics_filter_schema) ?? "unmuted_topics",
    );
    // As in the web app, the search stays while the user is in other
    // views.
    const [search, set_search] = createSignal(untrack(() => kept_search.get(state)));
    const [collapsed, set_collapsed] = createSignal<ReadonlySet<string>>(
        new Set(load_saved(INBOX_COLLAPSED_KEY, z.array(z.string()))),
    );
    const {opened, follow_open_row} = create_opened_conversations(state);
    const unread_rows = createMemo(() => get_unread_rows(state));
    const data = createMemo(() =>
        get_inbox_data(state, filter(), search(), {unread_rows: unread_rows(), opened: opened()}),
    );
    const open_key = createMemo((): string | undefined => {
        const narrow = props.open_narrow;
        if (narrow?.kind === "topic") {
            return topic_key(narrow.channel_id, narrow.topic);
        }
        return narrow?.kind === "dm"
            ? pm_lookup_key_from_user_ids(narrow.user_ids, state.current_user_id)
            : undefined;
    });
    follow_open_row(
        createMemo(
            () => {
                const key = open_key();
                return key === undefined ? undefined : find_unread_row(data(), key);
            },
            {
                equals: (a, b) =>
                    a?.key === b?.key && a?.latest_message_id === b?.latest_message_id,
            },
        ),
    );
    // Also those that the filters or the user's settings hide.
    const has_unreads = createMemo(() => Object.keys(state.unread_message_ids).length > 0);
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

    const folds: InboxFolds = {is_collapsed, toggle};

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

    return (
        <InboxPage
            search={search()}
            opens_beside={props.opens_beside === true}
            has_open_conversation={props.open_narrow !== undefined}
            open_key={open_key()}
        >
            <div
                class="view-tools inbox-head"
                role="group"
                aria-label={$t({defaultMessage: "Inbox filters"})}
            >
                <TopicsFilterDropdown filter={filter()} on_change={change_filter} />
                <FilterField
                    value={search()}
                    placeholder={$t({defaultMessage: "Filter by name"})}
                    label={$t({defaultMessage: "Filter by name"})}
                    keeps_text_on_escape
                    on_input={change_search}
                />
                <button
                    type="button"
                    class="inbox-mark-read-button"
                    data-nav-tool=""
                    // Keeps the focus when the last message is read.
                    aria-disabled={has_unreads() ? undefined : "true"}
                    // Where there is only room for its icon.
                    data-tooltip={$t({defaultMessage: "Mark all as read"})}
                    data-tooltip-truncated=""
                    aria-haspopup="dialog"
                    onClick={(event) => {
                        if (has_unreads()) {
                            open_view_confirm("mark_all_as_read", event.currentTarget);
                        }
                    }}
                >
                    <MarkAsReadIcon class="inbox-mark-read-icon" />
                    <span>{$t({defaultMessage: "Mark all as read"})}</span>
                </button>
            </div>
            <Show when={is_empty()}>
                <Show
                    when={search() === ""}
                    fallback={
                        <EmptyState
                            icon={SearchIcon}
                            title={$t({defaultMessage: "No conversations match your filters."})}
                        >
                            <SearchMessagesStep query={search()} />
                            <ClearFilterStep
                                on_click={() => {
                                    change_search("");
                                }}
                            />
                        </EmptyState>
                    }
                >
                    <EmptyState
                        icon={navigation_icons.inbox}
                        title={$t({
                            defaultMessage: "There are no unread messages in your inbox.",
                        })}
                    >
                        <Show when={filter() === "followed_topics"}>
                            <NextStepButton
                                icon={navigation_icons.inbox}
                                on_click={() => {
                                    change_filter("unmuted_topics");
                                }}
                            >
                                {$t({defaultMessage: "Include topics you don't follow"})}
                            </NextStepButton>
                        </Show>
                        <RecentConversationsStep />
                        <CombinedFeedStep />
                        <BrowseChannelsStep />
                    </EmptyState>
                </Show>
            </Show>
            <Show when={data().direct_messages.rows.length > 0}>
                <InboxDirectMessageSection
                    folds={folds}
                    direct_messages={data().direct_messages}
                    open_key={open_key()}
                />
            </Show>
            <For each={data().folders} keyed={(folder) => folder.id}>
                {(folder) => (
                    <InboxFolderSection
                        folds={folds}
                        folder={folder()}
                        is_only_folder={data().folders.length === 1}
                        open_key={open_key()}
                    />
                )}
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
