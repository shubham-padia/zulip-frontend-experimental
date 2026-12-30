// What a phone's list of channels says of each one: who wrote last,
// where and when. The list is in that order, newest first, below the
// pinned channels.

import type {Accessor} from "solid-js";
import {createEffect, createMemo, untrack} from "solid-js";

import {create_today} from "../clock.ts";
import {$t} from "../i18n.ts";
import {isolated_name} from "../layout/page_direction.ts";
import {is_user_muted} from "../muted_users.ts";
import {first_names} from "../pills/first_names.ts";
import type {RecentTopic} from "../recent_view/recent_view_data.ts";
import {create_recent_conversations} from "../recent_view/recent_view_data.ts";
import type {AppActions, AppState, Channel} from "../state/types.ts";
import {is_topic_muted} from "../state/user_topics.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {strcmp} from "../util.ts";

// The topic of each channel's last message, newest first. Muted topics
// count only in a channel without others.
export function latest_topics(
    conversations: Iterable<RecentTopic>,
    state: Pick<AppState, "user_topics">,
): ReadonlyMap<number, RecentTopic> {
    const latest = new Map<number, RecentTopic>();
    const latest_muted = new Map<number, RecentTopic>();
    for (const topic of conversations) {
        const {channel_id} = topic;
        if (latest.has(channel_id)) {
            continue;
        }
        if (!is_topic_muted(state, channel_id, topic.topic)) {
            latest.set(channel_id, topic);
        } else if (!latest_muted.has(channel_id)) {
            latest_muted.set(channel_id, topic);
        }
    }
    return new Map([...latest_muted, ...latest]);
}

// Pinned channels come first and muted ones last. In each part, those of
// which the app has no messages come last, by name.
export function sort_channels_by_latest(
    channels: readonly Channel[],
    latest: ReadonlyMap<number, RecentTopic>,
): Channel[] {
    const last_message_id = (channel: Channel): number =>
        latest.get(channel.stream_id)?.last_message_id ?? 0;
    return channels.toSorted(
        (a, b) =>
            Number(a.is_muted) - Number(b.is_muted) ||
            Number(b.pin_to_top) - Number(a.pin_to_top) ||
            last_message_id(b) - last_message_id(a) ||
            strcmp(a.name, b.name),
    );
}

export type PhoneChannelList = {
    today: Accessor<Date>;
    sort: (channels: readonly Channel[]) => Channel[];
    latest: (channel_id: number) => RecentTopic | undefined;
    // Such as "Iago in lunch". Leaves out a muted user's name.
    latest_text: (topic: RecentTopic) => string;
};

// Follows the messages, and loads the history that Recent conversations
// shows, only while the list is on the screen.
export function create_phone_channel_list(options: {
    state: AppState;
    actions: Pick<AppActions, "load_recent_view_history" | "load_more_recent_view_history">;
    is_shown: () => boolean;
}): PhoneChannelList {
    const {state, actions, is_shown} = options;
    const conversations = createMemo(() =>
        is_shown() ? create_recent_conversations(state) : undefined,
    );
    // Before the oldest message of the history, the app has only what the
    // user opened, such as a search, so that it can't tell which message
    // of a channel is the last. Until some history is there, the list
    // shows what it can.
    function is_in_history(message_id: number): boolean {
        const {oldest_message_id, found_oldest} = state.recent_view_history;
        return found_oldest || oldest_message_id === undefined || message_id >= oldest_message_id;
    }
    const latest = createMemo(
        (previous?: ReadonlyMap<number, RecentTopic>): ReadonlyMap<number, RecentTopic> => {
            const all = conversations();
            return all === undefined
                ? (previous ?? new Map<number, RecentTopic>())
                : latest_topics(
                      all()
                          .filter((conversation) => conversation.kind === "topic")
                          .filter((topic) => is_in_history(topic.last_message_id)),
                      state,
                  );
        },
    );
    const sender_names = createMemo((): ReadonlyMap<number, string> => {
        const sender_ids = [
            ...new Set(
                latest()
                    .values()
                    .map((topic) => topic.sender_ids[0]!),
            ),
        ];
        const names = first_names(sender_ids.map((id) => state.users[id]?.full_name ?? ""));
        return new Map(
            sender_ids.map((id, index) => {
                const user = state.users[id];
                // A bot's first word, such as "Notification", is no name.
                return [id, user?.is_bot === true ? user.full_name : names[index]!];
            }),
        );
    });

    createEffect(
        () => ({shown: is_shown(), status: state.recent_view_history.status}),
        ({shown, status}, previous) => {
            // What failed is tried again when the list is opened again.
            const was_shown = previous?.shown === true;
            if (shown && (status === "not_loaded" || (status === "failed" && !was_shown))) {
                void load_history();
            }
        },
    );
    async function load_history(): Promise<void> {
        const has_some = untrack(() => state.recent_view_history.oldest_message_id) !== undefined;
        try {
            // Goes on from the messages that came before a failure.
            await (has_some
                ? actions.load_more_recent_view_history()
                : actions.load_recent_view_history());
        } catch {
            // The channels show without what isn't known of them.
        }
    }

    function latest_text(topic: RecentTopic): string {
        const topic_name = get_final_topic_display_name(topic.topic, state.realm);
        const sender_id = topic.sender_ids[0]!;
        const sender =
            sender_id === state.current_user_id
                ? $t({defaultMessage: "You"})
                : (sender_names().get(sender_id) ?? "");
        return sender === "" || is_user_muted(state, sender_id)
            ? topic_name
            : $t(
                  {defaultMessage: "{sender} in {topic}"},
                  {sender: isolated_name(sender), topic: isolated_name(topic_name)},
              );
    }

    return {
        today: create_today(),
        sort: (channels) => sort_channels_by_latest(channels, latest()),
        latest: (channel_id) => latest().get(channel_id),
        latest_text,
    };
}
