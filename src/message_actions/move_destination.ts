// Where the messages of the move dialog go: the channel and topic that
// the user picks, and what keeps them from moving there.

import {createEffect, createSignal, flush} from "solid-js";

import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {user_can_move_messages_within_channel} from "../state/message_permissions.ts";
import {is_empty_topic_only_channel} from "../state/topics_policy.ts";

import type {TopicRef} from "./message_move.ts";
import {destination_topic, move_blocker} from "./message_move.ts";

type ChannelInfo = ReturnType<typeof get_channel_info>;

export type MoveDestination = {
    channel_id: () => number;
    channel: () => ChannelInfo;
    choose_channel: (channel_id: number) => void;
    set_topic: (topic: string) => void;
    can_change_topic: () => boolean;
    // The topic to show in the field, undefined if the user can't change
    // it.
    typed_topic: () => string | undefined;
    // The topic that the messages move to.
    new_topic: () => string;
    // The channel's topics, once known.
    channel_topics: () => string[] | undefined;
    blocker: () => ReturnType<typeof move_blocker>;
};

export function create_move_destination(options: {
    from: TopicRef;
    from_channel: ChannelInfo;
    // Whether the user may change the topic within the channel.
    can_change_topic_here: boolean;
}): MoveDestination {
    const {from, from_channel, can_change_topic_here} = options;
    const {state, actions} = use_app();
    const [channel_id, set_channel_id] = createSignal(from.stream_id);
    const [topic, set_topic] = createSignal(from.topic);
    // The topics of channels the user is not subscribed to, which
    // the state does not keep.
    const [fetched_topics, set_fetched_topics] = createSignal<Record<number, string[]>>({});

    const channel = (): ChannelInfo => get_channel_info(state, channel_id());
    const empty_topic_only = (): boolean => is_empty_topic_only_channel(channel(), state.realm);
    // As the web app, another channel lets the user rename the
    // topic where its own settings allow it.
    const can_change_topic = (): boolean => {
        if (empty_topic_only()) {
            return false;
        }
        if (channel_id() === from.stream_id) {
            return can_change_topic_here;
        }
        const target = channel();
        return (
            (from_channel !== undefined &&
                user_can_move_messages_within_channel(state, from_channel)) ||
            (target !== undefined && user_can_move_messages_within_channel(state, target))
        );
    };
    const typed_topic = (): string | undefined => {
        if (empty_topic_only()) {
            return "";
        }
        return can_change_topic() ? topic() : undefined;
    };
    const channel_topics = (): string[] | undefined => {
        const id = channel_id();
        if (state.channels[id] !== undefined) {
            return state.topics[id]?.map((summary) => summary.topic);
        }
        return fetched_topics()[id];
    };
    const new_topic = (): string =>
        destination_topic(state, {
            channel_id: channel_id(),
            typed_topic: typed_topic(),
            old_topic: from.topic,
        });
    const blocker = (): ReturnType<typeof move_blocker> =>
        move_blocker(state, {
            from,
            channel_id: channel_id(),
            typed_topic: typed_topic(),
            channel_topics: channel_topics(),
        });

    // The topics of the channel the messages move to, for the topic
    // suggestions, the merge warning and the new topic check.
    async function fetch_topics(id: number): Promise<void> {
        try {
            const names = await actions.fetch_channel_topic_names(id);
            set_fetched_topics((topics) => ({...topics, [id]: names}));
        } catch {
            // The server checks the move.
        }
    }
    createEffect(
        () => ({
            id: channel_id(),
            is_subscribed: state.channels[channel_id()] !== undefined,
            is_fetched: fetched_topics()[channel_id()] !== undefined,
        }),
        ({id, is_subscribed, is_fetched}) => {
            if (is_subscribed) {
                actions.load_channel_topics(id);
            } else if (!is_fetched) {
                void fetch_topics(id);
            }
        },
    );

    return {
        channel_id,
        channel,
        choose_channel(id) {
            set_channel_id(id);
            // What the user may change depends on the channel.
            flush();
            if (!can_change_topic()) {
                set_topic(from.topic);
            }
        },
        set_topic,
        can_change_topic,
        typed_topic,
        new_topic,
        channel_topics,
        blocker,
    };
}
