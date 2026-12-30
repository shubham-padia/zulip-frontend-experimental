import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, flush, untrack} from "solid-js";

import {channel_name_color, vivid_channel_color} from "../channel_color.ts";
import {
    channel_link_opens_topic_list,
    channel_url_by_user_setting,
} from "../channels/channel_url.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon, ChevronRightIcon, navigation_icons} from "../icons.tsx";
import {use_message_actions} from "../message_actions/message_actions.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {PopoverButton} from "../popovers/popover_button.tsx";
import {VisibilityPolicyIcon} from "../popovers/topic_visibility_picker.tsx";
import {RESOLVED_TOPIC_PREFIX, is_resolved} from "../resolved_topic.ts";
import {highlighted_topic_parts} from "../search/search_highlight.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel, subscription_color} from "../state/channel_info.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {ChannelInfo, ChannelMessage, Message} from "../state/types.ts";
import {get_topic_visibility_policy} from "../state/user_topics.ts";
import {ResolvedTopicCheck, TopicLabel} from "../topic_label.tsx";
import {get_final_topic_display_name} from "../topics.ts";
import {same_stream_and_topic} from "../util.ts";
import {visibility_policy_label} from "../views/view_menu.tsx";

import {ConversationPeople} from "./conversation_people.tsx";
import {DirectMessageHeader} from "./direct_message_header.tsx";
import {InlineTopicEdit} from "./inline_topic_edit.tsx";
import {open_next_feed_at_shown_message} from "./opening_place.ts";
import {TopicControls} from "./topic_controls.tsx";
import type {TopicEdit, TopicEdits} from "./topic_edits.ts";
import {create_topic_edits} from "./topic_edits.ts";

import "./recipient_header.css";

type HeaderProps = {
    // The block's first message.
    message: Message;
    // The narrow the feed shows.
    narrow: Narrow;
    // For a search, the topic as HTML with the server's highlights.
    match_topic?: string | undefined;
    // Whether it is the title of its conversation, above the feed.
    is_title?: boolean | undefined;
    // The day of the first message below, at the end.
    date?: JSX.Element;
    // The feed's topics being renamed in place.
    topic_edits?: TopicEdits | undefined;
};

// A topic with the server's highlights. The mark of a resolved one is
// an icon, as elsewhere.
function HighlightedTopic(props: {match_topic: string}): JSX.Element {
    const parts = createMemo(() => highlighted_topic_parts(props.match_topic));
    const has_mark = (): boolean => is_resolved(parts()[0]?.text ?? "");
    return (
        <>
            <Show when={has_mark()}>
                <ResolvedTopicCheck />
            </Show>
            <For each={parts()}>
                {(part, index) => {
                    const text = (): string =>
                        index() === 0 && has_mark()
                            ? part.text.slice(RESOLVED_TOPIC_PREFIX.length)
                            : part.text;
                    return (
                        <Show when={part.highlight} fallback={text()}>
                            <span class="highlight">{text()}</span>
                        </Show>
                    );
                }}
            </For>
        </>
    );
}

// The channel's icon in a conversation's title, which opens the
// channel's menu, as the channel's name in Zulip's navbar does. The
// name beside it is a link to the channel.
function ChannelMenuTile(props: {channel: ChannelInfo}): JSX.Element {
    return (
        <PopoverButton
            popover={{
                kind: "channel",
                channel_id: props.channel.stream_id,
                context: "navbar",
                placement: "bottom-start",
            }}
            class="recipient-header-channel-icon recipient-header-channel-menu"
            label={$t({defaultMessage: "Channel actions"})}
            tooltip={$t({defaultMessage: "Channel actions"})}
        >
            <ChannelIcon class="app-icon" channel={props.channel} />
        </PopoverButton>
    );
}

function FollowedMark(): JSX.Element {
    const label = (): string => visibility_policy_label("followed");
    return (
        <span
            class="recipient-header-followed"
            role="img"
            aria-label={label()}
            data-tooltip={label()}
        >
            <VisibilityPolicyIcon policy="followed" class="app-icon" />
        </span>
    );
}

function ChannelHeader(
    props: Omit<HeaderProps, "message"> & {message: ChannelMessage},
): JSX.Element {
    const {state, actions} = use_app();
    const message_actions = use_message_actions();
    // Outside a feed, the header keeps its own.
    const topic_edits = untrack(
        () => props.topic_edits ?? create_topic_edits(state, (message_id) => message_id),
    );
    // Archived channels too, which Zulip still names and marks.
    const channel = createMemo(() => find_channel(state, props.message.stream_id));
    const color = createMemo(() => subscription_color(state, props.message.stream_id));
    const channel_name = (): string => channel()?.name ?? $t({defaultMessage: "Unknown channel"});
    const topic_name = (): string => get_final_topic_display_name(props.message.topic, state.realm);
    // As in the web app, the channel's name leads where the user's
    // web_channel_default_view setting says a channel link does.
    const channel_url = createMemo(() =>
        channel_url_by_user_setting(state, props.message.stream_id),
    );
    const topic_narrow = (): Narrow => ({
        kind: "topic",
        channel_id: props.message.stream_id,
        topic: props.message.topic,
    });
    const topic_url = createMemo(() =>
        narrow_to_hash(topic_narrow(), make_narrow_url_context(state)),
    );
    // As Zulip's narrows_by_topic click handler, the topic opens at
    // the selected message, when it is in this conversation, or else
    // at the block's first message.
    function open_topic_here(event: MouseEvent): void {
        if (
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey ||
            narrow_key(topic_narrow()) === narrow_key(props.narrow)
        ) {
            return;
        }
        const selected_id = message_actions?.selected_id();
        const selected = selected_id === undefined ? undefined : state.messages[selected_id];
        const in_conversation =
            selected?.type === "stream" && same_stream_and_topic(selected, props.message);
        open_next_feed_at_shown_message(
            {state, actions},
            topic_narrow(),
            in_conversation ? selected.id : props.message.id,
        );
    }
    // A conversation's title shows its topic's policy at the end. As in
    // the web app, the policy counts only in subscribed channels.
    const is_followed = createMemo(
        () =>
            props.is_title !== true &&
            state.channels[props.message.stream_id] !== undefined &&
            get_topic_visibility_policy(state, props.message.stream_id, props.message.topic) ===
                "followed",
    );
    const topic_link = (): JSX.Element => (
        <a
            dir="auto"
            class={[
                "recipient-header-topic text-selectable-link",
                {"recipient-header-topic-empty": props.message.topic === ""},
            ]}
            href={topic_url()}
            draggable="false"
            onClick={open_topic_here}
            data-tooltip={
                props.narrow.kind === "topic"
                    ? undefined
                    : $t(
                          {
                              defaultMessage: "Go to #{display_recipient} > {topic_display_name}",
                          },
                          {
                              display_recipient: channel_name(),
                              topic_display_name: topic_name(),
                          },
                      )
            }
            data-tooltip-hotkey="S"
        >
            <Show
                when={props.message.topic !== "" && props.match_topic}
                fallback={<TopicLabel topic={props.message.topic} />}
            >
                {(match_topic) => <HighlightedTopic match_topic={match_topic()} />}
            </Show>
        </a>
    );
    let header: HTMLDivElement | undefined;
    // The topic's form gives the focus back to the button that opened
    // it, which is drawn again.
    function stop_edit(edit: TopicEdit): void {
        const had_focus = header?.contains(document.activeElement) === true;
        topic_edits.stop(edit);
        if (had_focus) {
            // The store may be in the middle of a write that shows the
            // new name, where flush() is not allowed.
            queueMicrotask(() => {
                flush();
                header?.querySelector<HTMLElement>(".recipient-header-edit-topic")?.focus();
            });
        }
    }
    return (
        <div
            ref={(element) => {
                header = element;
            }}
            class="recipient-header recipient-header-channel"
            style={{
                "--color-recipient-channel": vivid_channel_color(color()),
                "--color-recipient-channel-name-light": channel_name_color(color(), "light"),
                "--color-recipient-channel-name-dark": channel_name_color(color(), "dark"),
            }}
        >
            <Show when={props.is_title === true && channel()}>
                {(channel) => <ChannelMenuTile channel={channel()} />}
            </Show>
            {/* The title of a channel's feed names it already. */}
            <Show when={props.narrow.kind !== "channel"}>
                <a
                    class="recipient-header-channel-name text-selectable-link"
                    href={channel_url()}
                    draggable="false"
                    data-tooltip={$t(
                        {defaultMessage: "Go to #{display_recipient}"},
                        {display_recipient: channel_name()},
                    )}
                    data-tooltip-hotkey={
                        channel_link_opens_topic_list(state, props.message.stream_id) ? "Y" : "S"
                    }
                >
                    <Show
                        when={channel()}
                        fallback={
                            <navigation_icons.channel class="recipient-header-channel-icon channel-sign" />
                        }
                    >
                        {(channel) => (
                            <Show when={props.is_title !== true}>
                                <ChannelIcon
                                    class="recipient-header-channel-icon channel-sign"
                                    channel={channel()}
                                />
                            </Show>
                        )}
                    </Show>
                    <span dir="auto" class="recipient-header-channel-label">
                        {channel_name()}
                    </span>
                    {/* As Zulip's template, with Zulip's translated word
                        in parentheses. */}
                    <Show when={channel()?.is_archived}>
                        <i class="recipient-header-channel-archived">
                            ({$t({defaultMessage: "archived"})})
                        </i>
                    </Show>
                </a>
                <ChevronRightIcon class="recipient-header-separator" />
            </Show>
            <Show when={props.is_title}>
                <ConversationPeople narrow={props.narrow} />
            </Show>
            <Show
                when={topic_edits.find(props.message.id)}
                keyed
                fallback={
                    <>
                        <Show when={is_followed()} fallback={topic_link()}>
                            <span class="recipient-header-topic-place">
                                {topic_link()}
                                <FollowedMark />
                            </span>
                        </Show>
                        <TopicControls
                            message={props.message}
                            topic_url={topic_url()}
                            on_edit={() => {
                                topic_edits.start(props.message);
                            }}
                        />
                    </>
                }
            >
                {(edit) => (
                    <InlineTopicEdit
                        edit={edit}
                        on_done={() => {
                            stop_edit(edit);
                        }}
                        on_error={(text) => {
                            message_actions?.show_notice(text, "failed");
                            topic_edits.keep_refused(edit);
                        }}
                    />
                )}
            </Show>
            {props.date}
        </div>
    );
}

// The header above a block of messages to one conversation: the
// topic tinted in its channel's color, or the people in a direct
// message conversation.
export function RecipientHeader(props: HeaderProps): JSX.Element {
    return (
        <Switch>
            <Match when={props.message.type === "stream" ? props.message : undefined}>
                {(message) => (
                    <ChannelHeader
                        message={message()}
                        narrow={props.narrow}
                        match_topic={props.match_topic}
                        topic_edits={props.topic_edits}
                        is_title={props.is_title}
                        date={props.date}
                    />
                )}
            </Match>
            <Match when={props.message.type === "private" ? props.message : undefined}>
                {(message) => (
                    <DirectMessageHeader
                        message={message()}
                        narrow={props.narrow}
                        is_title={props.is_title}
                        date={props.date}
                    />
                )}
            </Match>
        </Switch>
    );
}
