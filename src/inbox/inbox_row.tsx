// The rows of Inbox, for a topic or a direct message conversation.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {report_failure} from "../hotkeys/report_failure.ts";
import {navigation_icons} from "../icons.tsx";
import {MutedSenderAvatar} from "../message_feed/muted_messages.tsx";
import {is_user_muted} from "../muted_users.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_permalink_hash, narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Channel, User} from "../state/types.ts";
import {topic_display_name} from "../topics.ts";
import {user_avatar_url} from "../typeahead/person_typeahead_item.tsx";
import {RecipientNames} from "../user_status/recipient_names.tsx";
import {VisibilityPolicyButton} from "../views/view_menu.tsx";
import {MarkAsReadCount, TopicMenuButton, UnreadMentionMarker} from "../views/view_parts.tsx";

import type {InboxDirectMessageRow, InboxTopicRow} from "./inbox_util.ts";

// A topic's row, in a channel's group or in the Inbox view of one
// channel.
export function InboxTopicRowView(props: {
    row: InboxTopicRow;
    channel: Channel | undefined;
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
            {/* As in the web app, an archived channel's topics have no
                visibility button. */}
            <Show
                when={props.channel?.is_archived !== true}
                fallback={<span class="inbox-row-visibility-spacer" />}
            >
                <VisibilityPolicyButton
                    policy={props.row.visibility_policy}
                    channel={props.channel}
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

// As Frosted: the other participant's picture, or a group icon.
function DirectMessageAvatar(props: {user_ids: number[]}): JSX.Element {
    const {state} = use_app();
    const user = (): User | undefined =>
        props.user_ids.length === 1 ? state.users[props.user_ids[0]!] : undefined;
    return (
        <Show
            when={user()}
            fallback={
                <navigation_icons.group_direct_message class="inbox-dm-avatar inbox-dm-group-icon" />
            }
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

export function InboxDirectMessageRowView(props: {row: InboxDirectMessageRow}): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    return (
        <div
            class="inbox-row"
            data-nav-row=""
            data-user-ids={props.row.user_ids.join(",")}
            data-last-message-id={props.row.latest_message_id}
        >
            <a
                class="inbox-row-link"
                data-nav-col=""
                href={narrow_to_hash({kind: "dm", user_ids: props.row.user_ids}, url_context)}
            >
                <DirectMessageAvatar user_ids={props.row.user_ids} />
                <span dir="auto" class="inbox-row-name">
                    <RecipientNames user_ids={props.row.user_ids} />
                </span>
            </a>
            <UnreadMentionMarker show={props.row.has_unread_mention} />
            <MarkAsReadCount
                count={props.row.unread_count}
                on_mark_as_read={() => {
                    void report_failure(
                        state,
                        actions.mark_narrow_as_read({kind: "dm", user_ids: props.row.user_ids}),
                    );
                }}
            />
        </div>
    );
}
