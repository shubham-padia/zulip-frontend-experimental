// A row of Recent conversations, for a topic or a direct message
// conversation, as recent_view_row.hbs.

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {ConversationPictures} from "../conversation_pictures.tsx";
import {relative_time_string} from "../dates.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t, intl} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import {MutedSenderAvatar} from "../message_feed/muted_messages.tsx";
import {format_exact_time} from "../message_feed/time_format.ts";
import {is_user_muted} from "../muted_users.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_near_hash, narrow_permalink_hash, narrow_to_hash} from "../narrow_url.ts";
import {get_recipient_names} from "../people.ts";
import {toggle_popover} from "../popovers/popover_state.ts";
import {use_app} from "../state/app_context.ts";
import {subscribed_channel} from "../state/channel_info.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Channel, VisibilityPolicy} from "../state/types.ts";
import {get_visibility_policy, is_topic_visible_in_home} from "../state/user_topics.ts";
import {TopicLabel} from "../topic_label.tsx";
import {get_final_topic_display_name} from "../topics.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";
import {RecipientNames} from "../user_status/recipient_names.tsx";
import {lower_same} from "../util.ts";
import {VisibilityPolicyButton} from "../views/view_menu.tsx";
import {MarkAsReadCount, TopicMenuButton, UnreadMentionMarker} from "../views/view_parts.tsx";

import type {RecentConversation, RecentDirectMessage, RecentTopic} from "./recent_view_data.ts";
import {avatars_of, conversation_unread_count, other_senders_tooltip} from "./recent_view_data.ts";

function ParticipantAvatars(props: {sender_ids: number[]}): JSX.Element {
    const {state} = use_app();
    const avatars = (): ReturnType<typeof avatars_of> => avatars_of(props.sender_ids);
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
                                <UserPicture
                                    class="recent-avatar recent-avatar-user user-card-trigger"
                                    user_id={sender_id}
                                    label={user().full_name}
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

// The channel's chip, in its column, and in the conversation's cell on
// narrow screens, where that column is hidden. As in the web app, it is
// no tab stop; the arrow keys reach it.
function ChannelChip(props: {channel: Channel | undefined; in_column: boolean}): JSX.Element {
    const {state} = use_app();
    const url_context = make_narrow_url_context(state);
    return (
        <Show when={props.channel}>
            {(found) => (
                <a
                    class={[
                        "recent-channel-link",
                        {"recent-narrow-channel-link": !props.in_column},
                    ]}
                    data-nav-col={props.in_column ? "channel" : undefined}
                    tabindex="-1"
                    href={narrow_to_hash(
                        {kind: "channel", channel_id: found().stream_id},
                        url_context,
                    )}
                    style={{
                        "--color-recent-channel": vivid_channel_color(found().color),
                    }}
                >
                    <span class="recent-channel-tile">
                        <ChannelIcon class="recent-channel-icon" channel={found()} />
                    </span>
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
}

function TopicCells(props: {conversation: RecentTopic}): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    const channel = createMemo(() => subscribed_channel(state, props.conversation.channel_id));
    const narrow = (): Narrow => ({
        kind: "topic",
        channel_id: props.conversation.channel_id,
        topic: props.conversation.topic,
    });
    const topic_name = (): string =>
        get_final_topic_display_name(props.conversation.topic, state.realm);
    const unread_count = (): number => conversation_unread_count(props.conversation, state);
    const has_mention = (): boolean =>
        Object.keys(state.unread_mention_ids).some((id) => {
            const message = state.unread_channel_messages[Number(id)];
            return (
                message !== undefined &&
                message.stream_id === props.conversation.channel_id &&
                lower_same(message.topic, props.conversation.topic)
            );
        });
    return (
        <>
            <div class="recent-cell recent-cell-channel" role="cell">
                <ChannelChip channel={channel()} in_column={true} />
            </div>
            <div class="recent-cell recent-cell-conversation" role="cell">
                <ChannelChip channel={channel()} in_column={false} />
                <a
                    class="recent-conversation-link"
                    data-nav-col="conversation"
                    data-nav-default=""
                    href={narrow_permalink_hash(
                        narrow(),
                        props.conversation.last_message_id,
                        url_context,
                    )}
                >
                    <span
                        dir="auto"
                        class={[
                            "recent-conversation-name",
                            {
                                "recent-conversation-name-empty-topic":
                                    props.conversation.topic === "",
                            },
                        ]}
                        data-tooltip={topic_name()}
                        data-tooltip-truncated=""
                    >
                        <TopicLabel topic={props.conversation.topic} />
                    </span>
                </a>
                <UnreadMentionMarker show={has_mention()} />
                <MarkAsReadCount
                    count={unread_count()}
                    muted={
                        !is_topic_visible_in_home(
                            state,
                            props.conversation.channel_id,
                            props.conversation.topic,
                        )
                    }
                    on_mark_as_read={() => {
                        void report_failure(state, actions.mark_narrow_as_read(narrow()));
                    }}
                />
            </div>
        </>
    );
}

// The buttons at the end of a topic's row: its visibility and its menu.
function TopicActions(props: {conversation: RecentTopic}): JSX.Element {
    const {state, actions} = use_app();
    const channel = createMemo(() => subscribed_channel(state, props.conversation.channel_id));
    const policy = (): VisibilityPolicy | undefined =>
        get_visibility_policy(state, props.conversation.channel_id, props.conversation.topic);
    return (
        <>
            {/* As in the web app, an archived channel's topics have no
                visibility button. */}
            <Show when={channel()?.is_archived !== true}>
                <VisibilityPolicyButton
                    policy={policy()}
                    channel={channel()}
                    on_change={(new_policy) => {
                        void report_failure(
                            state,
                            actions.set_topic_visibility_policy(
                                props.conversation.channel_id,
                                props.conversation.topic,
                                new_policy,
                            ),
                        );
                    }}
                />
            </Show>
            <TopicMenuButton
                channel_id={props.conversation.channel_id}
                topic={props.conversation.topic}
            />
        </>
    );
}

function DirectMessageCells(props: {conversation: RecentDirectMessage}): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    const narrow = (): Narrow => ({kind: "dm", user_ids: props.conversation.user_ids});
    const names = (): string =>
        intl.formatList(get_recipient_names(props.conversation.user_ids, state));
    const has_mention = (): boolean =>
        Object.keys(state.unread_mention_ids).some(
            (id) =>
                state.unread_direct_messages[Number(id)] === props.conversation.user_ids.join(","),
        );
    return (
        <>
            <div class="recent-cell recent-cell-channel" role="cell">
                <span class="recent-dm-label">
                    <ConversationPictures
                        user_ids={props.conversation.user_ids}
                        class="recent-dm-pictures"
                    />
                    <span class="recent-channel-name">
                        {$t({defaultMessage: "Direct messages"})}
                    </span>
                </span>
            </div>
            <div class="recent-cell recent-cell-conversation" role="cell">
                {/* On narrow screens, which hide the column above. */}
                <ConversationPictures
                    user_ids={props.conversation.user_ids}
                    class="recent-dm-pictures recent-narrow-dm-pictures"
                />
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
                        <RecipientNames user_ids={props.conversation.user_ids} />
                    </span>
                </a>
                <UnreadMentionMarker show={has_mention()} />
                <MarkAsReadCount
                    count={conversation_unread_count(props.conversation, state)}
                    on_mark_as_read={() => {
                        void report_failure(state, actions.mark_narrow_as_read(narrow()));
                    }}
                />
            </div>
        </>
    );
}

export function RecentRow(props: {
    conversation: RecentConversation;
    index: number;
    now: Date;
}): JSX.Element {
    const {state} = use_app();
    const url_context = make_narrow_url_context(state);
    const unread = (): boolean => conversation_unread_count(props.conversation, state) > 0;
    const topic = (): RecentTopic | undefined =>
        props.conversation.kind === "topic" ? props.conversation : undefined;
    const dm = (): RecentDirectMessage | undefined =>
        props.conversation.kind === "dm" ? props.conversation : undefined;
    return (
        <div
            class={["recent-row", "recent-grid", {"recent-row-unread": unread()}]}
            role="row"
            // Counting from 1, after the header.
            aria-rowindex={props.index + 2}
            data-nav-row=""
            data-channel-id={topic()?.channel_id}
            data-topic={topic()?.topic}
            data-user-ids={dm()?.user_ids.join(",")}
            data-last-message-id={props.conversation.last_message_id}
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
                <ParticipantAvatars sender_ids={props.conversation.sender_ids} />
            </div>
            <div
                class="recent-cell recent-cell-time"
                role="cell"
                data-tooltip={format_exact_time(
                    props.conversation.last_timestamp,
                    state.user_settings.twenty_four_hour_time,
                )}
            >
                <a
                    class="recent-time-link"
                    href={narrow_near_hash(
                        props.conversation.kind === "topic"
                            ? {
                                  kind: "topic",
                                  channel_id: props.conversation.channel_id,
                                  topic: props.conversation.topic,
                              }
                            : {kind: "dm", user_ids: props.conversation.user_ids},
                        props.conversation.last_message_id,
                        url_context,
                    )}
                    tabindex="-1"
                >
                    {relative_time_string(props.conversation.last_timestamp, props.now, "short")}
                </a>
            </div>
            <div class="recent-cell recent-cell-actions" role="cell">
                <Show when={topic()}>
                    {(conversation) => <TopicActions conversation={conversation()} />}
                </Show>
            </div>
        </div>
    );
}
