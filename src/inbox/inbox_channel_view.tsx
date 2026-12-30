// The Inbox view of one channel, which the web app calls its list of
// topics: all of the channel's topics, read or not, as in zulip/zulip's
// web/src/inbox_ui.ts (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, untrack} from "solid-js";
import * as z from "zod/mini";

import {get_channel_topics} from "../api/messages.ts";
import {FilterField} from "../controls/filter_field.tsx";
import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {LinkOffIcon, SearchIcon, navigation_icons} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel, subscribed_channel} from "../state/channel_info.ts";
import type {ChannelInfo, TopicSummary} from "../state/types.ts";
import {load_saved, save} from "../storage/local_storage.ts";
import {CenteredPageSteps} from "../views/centered_page.tsx";
import {EmptyState} from "../views/empty_state.tsx";
import {ErrorPage} from "../views/error_page.tsx";
import {LazyRows} from "../views/lazy_rows.tsx";
import {LoadingRows} from "../views/loading_rows.tsx";
import {
    BrowseChannelsStep,
    ClearFilterStep,
    NextStepButton,
    RecentConversationsStep,
    SearchMessagesStep,
    StartConversationStep,
} from "../views/next_steps.tsx";
import {TopicsFilterDropdown} from "../views/view_menu.tsx";
import {create_kept_value} from "../views/view_position.ts";
import type {TopicsFilter} from "../views/views_util.ts";
import {topics_filter_schema} from "../views/views_util.ts";

import {InboxPage} from "./inbox_page.tsx";
import {InboxTopicRowView} from "./inbox_row.tsx";
import {get_channel_view_rows} from "./inbox_util.ts";

export const INBOX_CHANNEL_FILTERS_KEY = "zulip_new_frontend.inbox_channel_filters";

// As the web app's per_channel_last_search_keyword: each channel's
// search, kept while the app runs.
const kept_searches = create_kept_value<ReadonlyMap<number, string>>(new Map());

// The topics fetched for a channel; for one that the store has no
// topics for, as the user is not subscribed to it or it is archived,
// the topics too.
type FetchedTopics = {channel_id: number; topics?: TopicSummary[]};

export function InboxChannelView(props: {channel_id: number}): JSX.Element {
    const {state, actions, account} = use_app();
    const channel = (): ChannelInfo | undefined => find_channel(state, props.channel_id);
    const [filters, set_filters] = createSignal<Record<string, TopicsFilter>>(
        load_saved(INBOX_CHANNEL_FILTERS_KEY, z.record(z.string(), topics_filter_schema)) ?? {},
    );
    const [searches, set_searches] = createSignal(untrack(() => kept_searches.get(state)));
    const [fetched, set_fetched] = createSignal<FetchedTopics | undefined>(undefined);

    const filter = (channel_id: number): TopicsFilter => filters()[channel_id] ?? "unmuted_topics";
    const search = (channel_id: number): string => searches().get(channel_id) ?? "";
    const is_loading = (channel_id: number): boolean => fetched()?.channel_id !== channel_id;

    function change_filter(channel_id: number, new_filter: TopicsFilter): void {
        const next = {...filters(), [channel_id]: new_filter};
        set_filters(next);
        save(INBOX_CHANNEL_FILTERS_KEY, next);
    }

    function change_search(channel_id: number, value: string): void {
        const next = new Map([...searches(), [channel_id, value]]);
        kept_searches.set(state, next);
        set_searches(next);
    }

    // As in the web app, Y in this view focuses its search.
    use_hotkeys({
        keys: ["Y"],
        priority: hotkey_priority.app,
        run() {
            const input = document.querySelector<HTMLInputElement>(
                ".inbox-view .filter-field-input",
            );
            input?.focus();
            return input !== null;
        },
    });

    function topics(channel_id: number): readonly TopicSummary[] {
        if (state.channels[channel_id] !== undefined) {
            return state.topics[channel_id] ?? [];
        }
        const current = fetched();
        return current?.channel_id === channel_id ? (current.topics ?? []) : [];
    }

    // As the web app, fetches the channel's topics when the view
    // opens, showing those known until they arrive.
    createEffect(
        () => {
            const id = channel()?.stream_id;
            return id === undefined
                ? undefined
                : {id, subscribed: state.channels[id] !== undefined};
        },
        (target) => {
            if (target === undefined) {
                return undefined;
            }
            const controller = new AbortController();
            void (async () => {
                let fetched_topics: TopicSummary[] | undefined;
                try {
                    if (target.subscribed) {
                        await actions.fetch_channel_topics(target.id);
                    } else {
                        // The user gets no events about new topics in
                        // such a channel, so the list stays.
                        const server_topics = await get_channel_topics(
                            account,
                            target.id,
                            controller.signal,
                        );
                        fetched_topics = server_topics.map((topic) => ({
                            topic: topic.name,
                            max_message_id: topic.max_id,
                        }));
                    }
                } catch {
                    // The view shows the topics known.
                }
                if (!controller.signal.aborted) {
                    set_fetched({
                        channel_id: target.id,
                        ...(fetched_topics !== undefined && {topics: fetched_topics}),
                    });
                }
            })();
            return () => {
                controller.abort();
            };
        },
    );

    return (
        <Show
            when={channel()}
            fallback={
                <ErrorPage
                    icon={LinkOffIcon}
                    title={$t({
                        defaultMessage:
                            "This channel doesn't exist, or you are not allowed to view it.",
                    })}
                >
                    <CenteredPageSteps>
                        <BrowseChannelsStep />
                        <RecentConversationsStep />
                    </CenteredPageSteps>
                </ErrorPage>
            }
        >
            {(current) => {
                const channel_id = (): number => current().stream_id;
                const rows = createMemo(() =>
                    get_channel_view_rows(
                        state,
                        current(),
                        topics(channel_id()),
                        filter(channel_id()),
                        search(channel_id()),
                    ),
                );
                return (
                    <InboxPage channel_id={channel_id()} search={search(channel_id())}>
                        <div
                            class="view-tools"
                            role="group"
                            aria-label={$t({defaultMessage: "Inbox filters"})}
                        >
                            <TopicsFilterDropdown
                                filter={filter(channel_id())}
                                channel_view
                                on_change={(new_filter) => {
                                    change_filter(channel_id(), new_filter);
                                }}
                            />
                            <FilterField
                                value={search(channel_id())}
                                placeholder={$t({defaultMessage: "Filter"})}
                                label={$t({defaultMessage: "Filter topics"})}
                                keeps_text_on_escape
                                on_input={(value) => {
                                    change_search(channel_id(), value);
                                }}
                            />
                        </div>
                        <Show when={rows().length === 0 && !is_loading(channel_id())}>
                            <Show
                                when={search(channel_id()) === ""}
                                fallback={
                                    <EmptyState
                                        icon={SearchIcon}
                                        title={$t({
                                            defaultMessage: "No topics match your filters.",
                                        })}
                                    >
                                        <SearchMessagesStep query={search(channel_id())} />
                                        <ClearFilterStep
                                            on_click={() => {
                                                change_search(channel_id(), "");
                                            }}
                                        />
                                    </EmptyState>
                                }
                            >
                                <EmptyState
                                    icon={navigation_icons.channel}
                                    title={$t({
                                        defaultMessage: "There are no topics in this view.",
                                    })}
                                >
                                    <Show when={filter(channel_id()) !== "all_topics"}>
                                        <NextStepButton
                                            icon={navigation_icons.channel}
                                            on_click={() => {
                                                change_filter(channel_id(), "all_topics");
                                            }}
                                        >
                                            {$t({defaultMessage: "Show all topics"})}
                                        </NextStepButton>
                                    </Show>
                                    <StartConversationStep
                                        message_type="channel"
                                        trigger="empty_feed_message"
                                    />
                                </EmptyState>
                            </Show>
                        </Show>
                        <div class="inbox-channel-topic-list">
                            <LazyRows each={rows()} row_key={(row) => row.key}>
                                {(row) => (
                                    <InboxTopicRowView
                                        row={row()}
                                        channel={subscribed_channel(state, channel_id())}
                                    />
                                )}
                            </LazyRows>
                        </div>
                        <Show when={is_loading(channel_id())}>
                            <LoadingRows class="inbox-loading" row_class="inbox-loading-row" />
                        </Show>
                    </InboxPage>
                );
            }}
        </Show>
    );
}
