// The rows of Inbox, for a topic or a direct message conversation.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {ConversationPictures} from "../conversation_pictures.tsx";
import {report_failure} from "../hotkeys/report_failure.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_permalink_hash, narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Channel} from "../state/types.ts";
import {TopicLabel} from "../topic_label.tsx";
import {RecipientNames} from "../user_status/recipient_names.tsx";
import {VisibilityPolicyButton} from "../views/view_menu.tsx";
import {MarkAsReadCount, TopicMenuButton, UnreadMentionMarker} from "../views/view_parts.tsx";

import type {InboxDirectMessageRow, InboxTopicRow} from "./inbox_util.ts";

// A topic's row, in a channel's group or in the Inbox view of one
// channel.
export function InboxTopicRowView(props: {
    row: InboxTopicRow;
    channel: Channel | undefined;
    // Whether the conversation is open beside the list.
    is_open?: boolean;
    // Whether the row stays only because the user opened it.
    was_opened?: boolean;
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
            class={[
                "inbox-row",
                {
                    "inbox-row-muted": muted(),
                    "inbox-row-read": props.row.unread_count === 0,
                    "inbox-row-open": props.is_open === true,
                    "inbox-row-opened": props.was_opened === true,
                },
            ]}
            data-nav-row=""
            data-channel-id={props.row.channel_id}
            data-topic={props.row.topic}
        >
            <a
                class="inbox-row-link"
                data-nav-col=""
                aria-current={props.is_open === true ? "true" : undefined}
                href={narrow_permalink_hash(narrow(), props.row.latest_message_id, url_context)}
            >
                <span
                    dir="auto"
                    class={[
                        "inbox-row-name",
                        {"inbox-row-name-empty-topic": props.row.topic === ""},
                    ]}
                >
                    <TopicLabel topic={props.row.topic} />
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
            {/* As in the web app, neither a spectator nor an archived
                channel's topics have a visibility button. */}
            <Show when={!state.is_spectator && props.channel?.is_archived !== true}>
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

export function InboxDirectMessageRowView(props: {
    row: InboxDirectMessageRow;
    is_open: boolean;
}): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    return (
        <div
            class={[
                "inbox-row",
                {
                    "inbox-row-open": props.is_open,
                    "inbox-row-opened": props.row.unread_count === 0,
                },
            ]}
            data-nav-row=""
            data-user-ids={props.row.user_ids.join(",")}
            data-last-message-id={props.row.latest_message_id}
        >
            <a
                class="inbox-row-link"
                data-nav-col=""
                aria-current={props.is_open ? "true" : undefined}
                href={narrow_to_hash({kind: "dm", user_ids: props.row.user_ids}, url_context)}
            >
                <ConversationPictures user_ids={props.row.user_ids} class="inbox-dm-pictures" />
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
