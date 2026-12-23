// Fetches channels' topic lists, as the web app's
// stream_topic_history_util.ts (Apache-2.0).

import {get_channel_topics} from "../api/messages.ts";

import type {ActionContext} from "./action_types.ts";
import {set_channel_topics} from "./messages.ts";
import {retry_in_background} from "./retry.ts";
import type {AppActions} from "./types.ts";

export type TopicFetch = Pick<
    AppActions,
    "load_channel_topics" | "fetch_channel_topics" | "refresh_topics" | "fetch_channel_topic_names"
> & {
    // Another state has replaced the one that requests in flight are
    // for.
    forget_requests: () => void;
};

export function create_topic_fetch(context: ActionContext): TopicFetch {
    const {account, state, update, signal} = context;

    // The requests in flight for channels' topic lists.
    const topic_requests = new Map<number, Promise<void>>();

    async function refresh_topics(channel_id: number): Promise<void> {
        const request = (async () => {
            const topics = await get_channel_topics(account, channel_id, signal);
            update((draft) => {
                set_channel_topics(draft, channel_id, topics);
                draft.fetched_topics[channel_id] = true;
            });
        })();
        topic_requests.set(channel_id, request);
        try {
            await request;
        } finally {
            if (topic_requests.get(channel_id) === request) {
                topic_requests.delete(channel_id);
            }
        }
    }

    // The channels whose topics are asked for again until they load.
    const topic_retries = new Set<number>();

    async function refresh_topics_in_background(channel_id: number): Promise<void> {
        try {
            await refresh_topics(channel_id);
        } catch (error) {
            if (topic_retries.has(channel_id)) {
                return;
            }
            topic_retries.add(channel_id);
            await retry_in_background({
                first_error: error,
                async request() {
                    await fetch_channel_topics(channel_id);
                },
                is_wanted: () => state.fetched_topics[channel_id] === undefined,
                signal,
            });
            topic_retries.delete(channel_id);
        }
    }

    function load_channel_topics(channel_id: number): void {
        if (state.fetched_topics[channel_id] === undefined && !topic_requests.has(channel_id)) {
            void refresh_topics_in_background(channel_id);
        }
    }

    async function fetch_channel_topics(channel_id: number): Promise<void> {
        if (state.fetched_topics[channel_id] === undefined) {
            await (topic_requests.get(channel_id) ?? refresh_topics(channel_id));
        }
    }

    return {
        load_channel_topics,
        fetch_channel_topics,
        refresh_topics,
        forget_requests() {
            topic_requests.clear();
        },

        async fetch_channel_topic_names(channel_id) {
            const topics = await get_channel_topics(account, channel_id, signal);
            return topics.map((topic) => topic.name);
        },
    };
}
