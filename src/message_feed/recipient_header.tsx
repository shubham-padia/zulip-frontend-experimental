import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, flush, untrack} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {
    channel_link_opens_topic_list,
    channel_url_by_user_setting,
} from "../channels/channel_url.ts";
import {ConversationIcon} from "../conversation_icon.tsx";
import {copy_conversation_link} from "../copy_conversation_link.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t, $t_parts, intl} from "../i18n.ts";
import {
    BotIcon,
    ChannelIcon,
    CheckLineIcon,
    ChevronRightIcon,
    EditLineIcon,
    ExternalLinkIcon,
    LinkLineIcon,
    MoreVerticalIcon,
    navigation_icons,
} from "../icons.tsx";
import {use_message_actions} from "../message_actions/message_actions.ts";
import {sorted_other_user_ids} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import {narrow_link} from "../popovers/channel_popover.tsx";
import {is_popover_open_from, toggle_popover} from "../popovers/popover_state.ts";
import {is_resolving, toggle_topic_resolved} from "../popovers/topic_actions.ts";
import {RESOLVED_TOPIC_PREFIX, is_resolved} from "../resolved_topic.ts";
import {highlighted_topic_parts} from "../search/search_highlight.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel, get_channel_info, subscription_color} from "../state/channel_info.ts";
import {can_resolve_topics, is_topic_editable} from "../state/message_permissions.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {ChannelInfo, ChannelMessage, DirectMessage, Message} from "../state/types.ts";
import {get_visibility_policy} from "../state/user_topics.ts";
import {ResolvedTopicCheck, TopicLabel} from "../topic_label.tsx";
import {topic_display_name} from "../topics.ts";
import {VisibilityPolicyButton} from "../views/view_menu.tsx";

import {ConversationPeople, ConversationPicture} from "./conversation_people.tsx";
import {direct_message_recipients} from "./direct_message_recipients.ts";
import {InlineTopicEdit} from "./inline_topic_edit.tsx";
import {open_next_feed_at_shown_message} from "./opening_place.ts";
import {RecipientHeaderButton} from "./recipient_header_button.tsx";
import type {TopicEdit, TopicEdits} from "./topic_edits.ts";
import {create_topic_edits} from "./topic_edits.ts";
import "../controls/icon_button.css";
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
    let button: HTMLButtonElement | undefined;
    return (
        <button
            ref={(element) => {
                button = element;
            }}
            type="button"
            class="recipient-header-channel-icon recipient-header-channel-menu"
            aria-label={$t({defaultMessage: "Channel actions"})}
            data-tooltip={$t({defaultMessage: "Channel actions"})}
            aria-haspopup="menu"
            aria-expanded={is_popover_open_from(button) ? "true" : "false"}
            onClick={(event) => {
                toggle_popover({
                    kind: "channel",
                    channel_id: props.channel.stream_id,
                    context: "navbar",
                    anchor: event.currentTarget,
                    placement: "bottom-start",
                });
            }}
        >
            <ChannelIcon class="app-icon" channel={props.channel} />
        </button>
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
    const channel_name = (): string => channel()?.name ?? $t({defaultMessage: "Unknown channel"});
    const topic_name = (): string => topic_display_name(props.message.topic, state.realm);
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
            selected?.type === "stream" &&
            selected.stream_id === props.message.stream_id &&
            selected.topic.toLowerCase() === props.message.topic.toLowerCase();
        open_next_feed_at_shown_message(
            {state, actions},
            topic_narrow(),
            in_conversation ? selected.id : props.message.id,
        );
    }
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
                "--color-recipient-channel": vivid_channel_color(
                    subscription_color(state, props.message.stream_id),
                ),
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
                            <navigation_icons.channel class="recipient-header-channel-icon" />
                        }
                    >
                        {(channel) => (
                            <Show when={props.is_title !== true}>
                                <ChannelIcon
                                    class="recipient-header-channel-icon"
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
                                              defaultMessage:
                                                  "Go to #{display_recipient} > {topic_display_name}",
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
                            message_actions?.show_notice(text);
                            topic_edits.keep_refused(edit);
                        }}
                    />
                )}
            </Show>
            {props.date}
        </div>
    );
}

// The topic's actions, as the controls of Zulip's recipient bar:
// edit the topic, resolve or unresolve it, copy a link to it, its
// visibility policy and its menu.
function TopicControls(props: {
    message: ChannelMessage;
    topic_url: string;
    // Starts renaming the topic in place.
    on_edit: () => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const message_actions = use_message_actions();
    const subscription = createMemo(() => state.channels[props.message.stream_id]);
    const is_known_channel = (): boolean =>
        find_channel(state, props.message.stream_id) !== undefined;
    let menu_button: HTMLButtonElement | undefined;
    const topic = (): {channel_id: number; topic: string} => ({
        channel_id: props.message.stream_id,
        topic: props.message.topic,
    });
    const resolved = (): boolean => is_resolved(props.message.topic);
    // General chat cannot be resolved.
    const may_resolve = (): boolean => {
        const current = get_channel_info(state, props.message.stream_id);
        return (
            props.message.topic !== "" &&
            current !== undefined &&
            can_resolve_topics(state, current)
        );
    };
    const resolve_label = (): string =>
        resolved()
            ? $t({defaultMessage: "Mark as unresolved"})
            : $t({defaultMessage: "Mark as resolved"});

    // As the web app's resolve button, through the block's first
    // message; Frosted shows a resolved topic's toggle as on.
    function toggle_resolved(): void {
        const was_resolved = resolved();
        void (async () => {
            try {
                await toggle_topic_resolved(state, actions, topic(), props.message.id);
            } catch {
                message_actions?.show_notice(
                    was_resolved
                        ? $t({defaultMessage: "Could not unresolve topic"})
                        : $t({defaultMessage: "Could not resolve topic"}),
                );
            }
        })();
    }

    function copy_link(): void {
        const url = narrow_link(state.realm.realm_url, props.topic_url);
        void (async () => {
            try {
                await copy_conversation_link(state, url, topic());
                message_actions?.show_notice($t({defaultMessage: "Copied!"}));
            } catch {
                message_actions?.show_notice($t({defaultMessage: "Could not copy the link."}));
            }
        })();
    }

    return (
        <span class="recipient-header-controls">
            {/* As Zulip's recipient bar, the links that linkifiers
                make of the topic, such as an issue number. */}
            <For each={props.message.topic_links ?? []}>
                {(link) => (
                    <a
                        class="icon-button icon-button-bar recipient-header-topic-link"
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={$t({defaultMessage: "Open {text}"}, {text: link.text})}
                        data-tooltip={$t({defaultMessage: "Open {text}"}, {text: link.text})}
                    >
                        <ExternalLinkIcon class="icon-button-icon" />
                    </a>
                )}
            </For>
            <Show when={message_actions !== undefined && is_topic_editable(state, props.message)}>
                <RecipientHeaderButton
                    class="recipient-header-edit-topic"
                    label={$t({defaultMessage: "Edit topic"})}
                    icon={EditLineIcon}
                    on_click={() => {
                        props.on_edit();
                    }}
                />
            </Show>
            <Show when={may_resolve()}>
                <RecipientHeaderButton
                    class={[
                        "recipient-header-resolve",
                        {"recipient-header-control-on": resolved()},
                    ]}
                    label={resolve_label()}
                    icon={CheckLineIcon}
                    pressed={resolved()}
                    disabled={is_resolving(topic())}
                    on_click={toggle_resolved}
                />
            </Show>
            <RecipientHeaderButton
                class="recipient-header-copy-link"
                label={$t({defaultMessage: "Copy link to topic"})}
                icon={LinkLineIcon}
                on_click={copy_link}
            />
            <Show when={!state.is_spectator && subscription()}>
                {(current) => (
                    <VisibilityPolicyButton
                        policy={get_visibility_policy(
                            state,
                            props.message.stream_id,
                            props.message.topic,
                        )}
                        channel={current()}
                        on_change={(policy) => {
                            void report_failure(
                                state,
                                actions.set_topic_visibility_policy(
                                    props.message.stream_id,
                                    props.message.topic,
                                    policy,
                                ),
                            );
                        }}
                    />
                )}
            </Show>
            {/* As Zulip's recipient bar, archived channels, and those
                the user is not subscribed to, keep the topic menu,
                without the visibility policy. */}
            <Show when={is_known_channel()}>
                <RecipientHeaderButton
                    ref={(element) => {
                        menu_button = element;
                    }}
                    class="recipient-header-topic-menu"
                    label={$t({defaultMessage: "Topic actions"})}
                    icon={MoreVerticalIcon}
                    menu_open={is_popover_open_from(menu_button)}
                    on_click={(event) => {
                        toggle_popover({
                            kind: "topic",
                            channel_id: props.message.stream_id,
                            topic: props.message.topic,
                            anchor: event.currentTarget,
                            placement: "bottom-start",
                        });
                    }}
                />
            </Show>
        </span>
    );
}

// The other participants' names, as recipient_row.hbs's
// z-user-names: a bot's name has a bot icon, and a guest's is marked
// where the organization asks for it.
function DirectMessageRecipients(props: {recipient_ids: readonly number[]}): JSX.Element {
    const {state} = use_app();
    const recipients = createMemo(() => direct_message_recipients(props.recipient_ids, state));
    return (
        <For each={recipients()}>
            {(recipient, index) => (
                <>
                    {recipient.name}
                    <Show when={recipient.is_bot}>
                        <span
                            class="recipient-header-dm-bot"
                            role="img"
                            aria-label={$t({defaultMessage: "Bot"})}
                        >
                            <BotIcon class="recipient-header-dm-bot-icon" />
                        </span>
                    </Show>
                    <Show when={recipient.is_guest}>
                        {"\u{A0}"}
                        <i class="recipient-header-dm-guest">{$t({defaultMessage: "(guest)"})}</i>
                    </Show>
                    {index() < recipients().length - 1 ? ", " : ""}
                </>
            )}
        </For>
    );
}

function DirectMessageHeader(
    props: Omit<HeaderProps, "message"> & {message: DirectMessage},
): JSX.Element {
    const {state} = use_app();
    const with_self = createMemo(() =>
        is_conversation_with_self(props.message.recipient_ids, state),
    );
    // Zulip joins these names with commas.
    const names = createMemo(() =>
        intl.formatList(get_recipient_names(props.message.recipient_ids, state), {
            style: "long",
            type: "unit",
        }),
    );
    const tooltip = createMemo(() => {
        if (props.narrow.kind === "dm") {
            return undefined;
        }
        return with_self()
            ? $t({defaultMessage: "Go to direct messages with yourself"})
            : $t(
                  {defaultMessage: "Go to direct messages with {display_reply_to_for_tooltip}"},
                  {display_reply_to_for_tooltip: names()},
              );
    });
    const url = createMemo(() =>
        narrow_to_hash(
            {
                kind: "dm",
                user_ids: sorted_other_user_ids(props.message.recipient_ids, state.current_user_id),
            },
            make_narrow_url_context(state),
        ),
    );
    return (
        <div class="recipient-header recipient-header-dm">
            <Show
                when={props.is_title}
                fallback={
                    <ConversationIcon
                        user_ids={props.message.recipient_ids}
                        class="recipient-header-dm-icon"
                    />
                }
            >
                <ConversationPicture user_ids={props.message.recipient_ids} />
            </Show>
            <a
                class="recipient-header-dm-label text-selectable-link"
                href={url()}
                draggable="false"
                data-tooltip={tooltip()}
                data-tooltip-hotkey="S"
            >
                <Show when={!with_self()} fallback={$t({defaultMessage: "Messages with yourself"})}>
                    {$t_parts<JSX.Element>(
                        {defaultMessage: "You and {recipients}"},
                        {
                            recipients: (
                                <DirectMessageRecipients
                                    recipient_ids={props.message.recipient_ids}
                                />
                            ),
                        },
                    )}
                </Show>
            </a>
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
