// Moving messages to another topic or channel, as the move modal
// that zulip/zulip's web/src/stream_popover.ts
// build_move_topic_to_stream_popover opens (Apache-2.0): from a
// message, which of its topic's messages move; from a topic, the
// whole topic. See https://zulip.com/help/move-content-to-another-topic
// and https://zulip.com/help/move-content-to-another-channel.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {
    Show,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    onSettled,
    untrack,
} from "solid-js";

import {error_text} from "../api/error_text.ts";
import type {MoveTimeLimit} from "../api/messages.ts";
import {move_time_limit_of} from "../api/messages.ts";
import {ChannelPicker} from "../compose/channel_picker.tsx";
import {can_use_empty_topic, is_empty_topic_only_channel} from "../compose/compose_validate.ts";
import {can_subscribe_others} from "../compose/compose_warnings.ts";
import {TopicInput} from "../compose/topic_input.tsx";
import {trap_tab} from "../focus_trap.ts";
import {$t, intl} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {$t_jsx} from "../settings/controls/t_jsx.tsx";
import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {
    MOVE_LIMIT_BUFFER_SECONDS,
    can_move_messages_within_channel,
    can_move_topic,
    channels_for_move,
    is_channel_editable,
    is_topic_editable,
} from "../state/message_permissions.ts";
import type {ChannelMessage, MessageMove} from "../state/types.ts";
import {topic_display_name} from "../topics.ts";

import type {MessageActions} from "./message_actions.ts";
import type {MessagePlacement, PropagateMode, TopicRef} from "./message_move.ts";
import {
    default_propagate_mode,
    destination_topic,
    merges_topics,
    move_blocker,
    moved_message_count,
    placement_in_view,
    remember_propagate_mode,
    unsubscribed_participants,
} from "./message_move.ts";

// As the web app's message_edit, the notices default to what the
// user last chose.
let notify_new_thread_default = true;
let notify_old_thread_default = false;

export type MoveFormProps = {
    // Where the messages are. The form keeps the first value, since
    // their events change the messages once they move.
    from: TopicRef;
    // The message the user moves, with the others of its topic that
    // they pick, or undefined to move the whole topic.
    message: ChannelMessage | undefined;
    // Whether the user may only rename the topic, as the topic
    // popover's "Rename topic".
    only_topic_edit: boolean;
    // The narrow on screen, if this client shows one, which picks
    // which messages move by default. Its feed follows the moved
    // messages, as it does for others' moves.
    narrow: Narrow | undefined;
    on_close: () => void;
    // Tells the user where a single message went.
    on_message_moved?: (text: string) => void;
};

// Naming more people than this would take too much room.
const MAX_NAMED_PARTICIPANTS = 5;

// As the web app's unsubscribed_participants_warning_banner.hbs.
function UnsubscribedParticipantsWarning(props: {
    user_ids: number[];
    channel: ReturnType<typeof get_channel_info>;
    // Whether only one message moves, rather than a conversation.
    single_message: boolean;
    on_subscribe: () => void;
}): JSX.Element {
    const {state} = use_app();
    const few = (): boolean => props.user_ids.length <= MAX_NAMED_PARTICIPANTS;
    const text = (): JSX.Element => {
        const tags = {
            "z-stream": () => <strong>{`#${props.channel?.name ?? ""}`}</strong>,
            "z-user-names": () => (
                <>
                    {"("}
                    <strong>
                        {intl.formatList(
                            props.user_ids.map((user_id) => state.users[user_id]?.full_name ?? ""),
                        )}
                    </strong>
                    {")"}
                </>
            ),
        };
        if (props.single_message) {
            return $t_jsx(
                {
                    defaultMessage:
                        "Message sender <z-user-names></z-user-names> is not subscribed to <z-stream></z-stream>.",
                },
                tags,
            );
        }
        return few()
            ? $t_jsx(
                  {
                      defaultMessage:
                          "Some topic participants <z-user-names></z-user-names> are not subscribed to <z-stream></z-stream>.",
                  },
                  tags,
              )
            : $t_jsx(
                  {
                      defaultMessage:
                          "{unsubscribed_participants_count} topic participants are not subscribed to <z-stream></z-stream>.",
                  },
                  {...tags, unsubscribed_participants_count: String(props.user_ids.length)},
              );
    };
    return (
        <div class="message-move-warning message-move-unsubscribed" role="status">
            <span>{text()}</span>
            <Show when={props.channel !== undefined && can_subscribe_others(state, props.channel)}>
                <button
                    type="button"
                    class="message-move-subscribe"
                    onClick={() => {
                        props.on_subscribe();
                    }}
                >
                    {few()
                        ? $t({defaultMessage: "Subscribe them"})
                        : $t({defaultMessage: "Subscribe all of them"})}
                </button>
            </Show>
        </div>
    );
}

export function MoveForm(props: MoveFormProps): JSX.Element {
    const {state, actions} = use_app();
    const title_id = createUniqueId();
    const channel_label_id = createUniqueId();
    const topic_error_id = createUniqueId();
    const select_id = createUniqueId();
    // As the web app's modal, the dialog keeps what it knew when it
    // opened: the messages, the user's permissions and where the
    // message was.
    const {
        from,
        message,
        only_topic_edit,
        narrow,
        from_channel,
        can_change_channel,
        can_change_topic_here,
        initial_placement,
    } = untrack(() => {
        const message = props.message;
        const from_channel = get_channel_info(state, props.from.stream_id);
        return {
            from: {...props.from},
            message,
            only_topic_edit: props.only_topic_edit,
            narrow: props.narrow,
            from_channel,
            // As the web app, the permissions of a message include its
            // time limits, with a few seconds of grace; a topic's do
            // not.
            can_change_channel:
                !props.only_topic_edit &&
                (message === undefined
                    ? from_channel !== undefined && can_move_topic(state, from_channel)
                    : is_channel_editable(state, message, MOVE_LIMIT_BUFFER_SECONDS)),
            can_change_topic_here:
                message === undefined
                    ? from_channel !== undefined &&
                      can_move_messages_within_channel(state, from_channel)
                    : is_topic_editable(state, message, MOVE_LIMIT_BUFFER_SECONDS),
            initial_placement:
                message === undefined || props.narrow === undefined
                    ? undefined
                    : placement_in_view(props.narrow, state, message),
        };
    });

    const [channel_id, set_channel_id] = createSignal(from.stream_id);
    const [topic, set_topic] = createSignal(from.topic);
    const [placement, set_placement] = createSignal<MessagePlacement | undefined>(
        initial_placement,
    );
    // Until the user chooses, the choice follows the message's place.
    const [chosen_mode, set_chosen_mode] = createSignal<PropagateMode>();
    const propagate_mode = (): PropagateMode | undefined => {
        if (message === undefined) {
            return "change_all";
        }
        const current = placement();
        return (
            chosen_mode() ??
            (current === undefined ? undefined : default_propagate_mode(from, current))
        );
    };
    const [notify_new, set_notify_new] = createSignal(notify_new_thread_default);
    const [notify_old, set_notify_old] = createSignal(notify_old_thread_default);
    const [saving, set_saving] = createSignal(false);
    const [error, set_error] = createSignal<string | undefined>(undefined);
    // The topics of channels the user is not subscribed to, which
    // the state does not keep.
    const [fetched_topics, set_fetched_topics] = createSignal<Record<number, string[]>>({});
    // After the server refused to move messages older than its time
    // limits, the move of the others the user may confirm.
    const [partial, set_partial] = createSignal<
        {limit: MoveTimeLimit; move: MessageMove} | undefined
    >(undefined);
    let dialog: HTMLDivElement | undefined;
    let channel_button: HTMLButtonElement | undefined;
    let topic_input: HTMLInputElement | undefined;
    const opener = document.activeElement;

    const channel = (): ReturnType<typeof get_channel_info> =>
        get_channel_info(state, channel_id());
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
            (from_channel !== undefined && can_move_messages_within_channel(state, from_channel)) ||
            (target !== undefined && can_move_messages_within_channel(state, target))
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
    const merges = (): boolean => {
        const mode = propagate_mode();
        return (
            mode !== undefined &&
            blocker() === undefined &&
            merges_topics({
                mode,
                old_topic: from.topic,
                new_topic: new_topic(),
                channel_topics: channel_topics() ?? [],
            })
        );
    };
    const count_text = (): string | undefined => {
        const mode = propagate_mode();
        if (mode === undefined) {
            return undefined;
        }
        const {count, exact} = moved_message_count(narrow, state, from, mode, message?.id);
        return exact
            ? $t(
                  {
                      defaultMessage:
                          "{count, plural, one {# message} other {# messages}} will be moved.",
                  },
                  {count},
              )
            : $t(
                  {
                      defaultMessage:
                          "At least {count, plural, one {# message} other {# messages}} will be moved.",
                  },
                  {count},
              );
    };
    const title = (): string => {
        const names = {
            channel: from_channel?.name ?? "",
            topic: topic_display_name(from.topic, state.realm),
        };
        if (message !== undefined) {
            return $t({defaultMessage: "Move messages from #{channel} › {topic}"}, names);
        }
        return only_topic_edit
            ? $t({defaultMessage: "Rename #{channel} › {topic}"}, names)
            : $t({defaultMessage: "Move #{channel} › {topic}"}, names);
    };

    // As the web app, a message whose place the view on screen
    // cannot tell is placed by the server.
    if (message !== undefined && initial_placement === undefined) {
        void (async () => {
            try {
                const {is_oldest, is_newest} = await actions.get_topic_placement(
                    from.stream_id,
                    from.topic,
                    message.id,
                );
                set_placement(is_oldest ? "first" : is_newest ? "last" : "intermediate");
            } catch {
                set_placement("intermediate");
            }
        })();
    }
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

    // Who loses track of the conversation when it goes to another
    // channel.
    createEffect(channel_id, (id) => {
        if (id === from.stream_id) {
            return;
        }
        void (async () => {
            try {
                await actions.load_channel_subscribers(id);
            } catch {
                // The dialog then does without the warning.
            }
        })();
    });
    const unsubscribed_ids = createMemo((): number[] => {
        const mode = propagate_mode();
        return mode === undefined
            ? []
            : unsubscribed_participants(state, {
                  from,
                  to_channel_id: channel_id(),
                  mode,
                  message_id: message?.id,
              });
    });

    async function subscribe_participants(): Promise<void> {
        set_error(undefined);
        try {
            await actions.subscribe_users_to_channel(channel_id(), unsubscribed_ids());
        } catch (error_) {
            set_error(error_text(error_, $t({defaultMessage: "Failed to subscribe participants"})));
        }
    }

    onSettled(() => {
        // As the web app, the topic has the focus, at its end.
        if (topic_input !== undefined && !topic_input.disabled) {
            topic_input.focus();
            topic_input.setSelectionRange(topic_input.value.length, topic_input.value.length);
        } else {
            channel_button?.focus();
        }
    });

    function close(): void {
        props.on_close();
        if (opener instanceof HTMLElement && opener.isConnected) {
            opener.focus();
        }
    }

    function on_moved(move: MessageMove): void {
        props.on_close();
        if (move.propagate_mode === "change_one" && message !== undefined) {
            props.on_message_moved?.(
                $t(
                    {defaultMessage: "Message moved to #{channel} › {topic}."},
                    {
                        channel:
                            get_channel_info(state, move.stream_id ?? from.stream_id)?.name ?? "",
                        topic: topic_display_name(move.topic, state.realm),
                    },
                ),
            );
        }
    }

    async function send(message_id: number, move: MessageMove): Promise<void> {
        set_saving(true);
        set_error(undefined);
        try {
            await actions.move_messages(message_id, move);
            on_moved(move);
        } catch (error_) {
            const limit = move_time_limit_of(error_);
            if (limit !== undefined && partial() === undefined) {
                set_partial({limit, move});
                return;
            }
            set_error(error_text(error_, $t({defaultMessage: "Could not move the messages."})));
        } finally {
            set_saving(false);
        }
    }

    async function submit(): Promise<void> {
        const mode = propagate_mode();
        if (saving() || mode === undefined || blocker() !== undefined) {
            return;
        }
        const move: MessageMove = {
            topic: new_topic(),
            stream_id: channel_id() === from.stream_id ? undefined : channel_id(),
            propagate_mode: mode,
            send_notification_to_old_thread: notify_old(),
            send_notification_to_new_thread: notify_new(),
        };
        notify_new_thread_default = notify_new();
        notify_old_thread_default = notify_old();
        if (message !== undefined) {
            await send(message.id, move);
            return;
        }
        set_saving(true);
        let message_id: number | undefined;
        try {
            message_id = await actions.get_topic_message_id(from.stream_id, from.topic);
        } catch (error_) {
            set_error(error_text(error_, $t({defaultMessage: "Error moving topic"})));
            return;
        } finally {
            set_saving(false);
        }
        if (message_id === undefined) {
            set_error($t({defaultMessage: "There are no messages to move."}));
            return;
        }
        await send(message_id, move);
    }

    // As the web app's handle_message_move_failure_due_to_time_limit:
    // the messages the user may move are the newest ones of the
    // topic.
    async function confirm_partial(): Promise<void> {
        const current = partial();
        if (current === undefined || saving()) {
            return;
        }
        await send(current.limit.first_message_id_allowed_to_move, {
            ...current.move,
            propagate_mode: "change_later",
        });
    }

    // The focus stays in the dialog, as in a modal.
    function on_keydown(event: KeyboardEvent): void {
        if (event.key === "Escape" && !event.defaultPrevented) {
            event.preventDefault();
            event.stopPropagation();
            close();
            return;
        }
        if (event.key === "Tab" && dialog !== undefined) {
            trap_tab(dialog, event);
        }
    }

    return (
        <div
            class="message-move-scrim"
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    close();
                }
            }}
        >
            <div
                ref={(element) => {
                    dialog = element;
                }}
                class="message-move-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby={title_id}
                onKeyDown={on_keydown}
            >
                <Show
                    when={partial()}
                    fallback={
                        <>
                            <DialogHeader title_id={title_id} on_close={close}>
                                {title()}
                            </DialogHeader>
                            <form
                                class="message-move-form"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    void submit();
                                }}
                            >
                                <Show when={merges()}>
                                    <p class="message-move-warning" role="status">
                                        {$t({
                                            defaultMessage:
                                                "You are moving messages to a topic that already exists. Messages from these topics will be combined.",
                                        })}
                                    </p>
                                </Show>
                                <Show when={unsubscribed_ids().length > 0}>
                                    <UnsubscribedParticipantsWarning
                                        user_ids={unsubscribed_ids()}
                                        channel={channel()}
                                        single_message={propagate_mode() === "change_one"}
                                        on_subscribe={() => {
                                            void subscribe_participants();
                                        }}
                                    />
                                </Show>
                                <Show when={!only_topic_edit}>
                                    <span id={channel_label_id} class="message-move-label">
                                        {$t({defaultMessage: "New channel"})}
                                    </span>
                                    <div
                                        class="message-move-field"
                                        data-tooltip={
                                            can_change_channel
                                                ? undefined
                                                : $t({
                                                      defaultMessage:
                                                          "You do not have permission to move messages to another channel in this organization.",
                                                  })
                                        }
                                    >
                                        <ChannelPicker
                                            ref={(element) => {
                                                channel_button = element;
                                                element.setAttribute(
                                                    "aria-describedby",
                                                    channel_label_id,
                                                );
                                            }}
                                            channel_id={channel_id()}
                                            channels={channels_for_move(state, from)}
                                            disabled={!can_change_channel}
                                            on_select={(id) => {
                                                set_channel_id(id);
                                                if (!can_change_topic()) {
                                                    set_topic(from.topic);
                                                }
                                                if (topic_input?.disabled === false) {
                                                    topic_input.focus();
                                                }
                                            }}
                                        />
                                    </div>
                                </Show>
                                <span class="message-move-label">
                                    {$t({defaultMessage: "New topic"})}
                                </span>
                                <div class="message-move-field">
                                    <TopicInput
                                        ref={(element) => {
                                            topic_input = element;
                                        }}
                                        channel_id={channel_id()}
                                        value={typed_topic() ?? from.topic}
                                        topics={channel_topics()}
                                        disabled={!can_change_topic()}
                                        placeholder={
                                            can_use_empty_topic(channel(), state.realm)
                                                ? state.realm.realm_empty_topic_display_name
                                                : $t({defaultMessage: "Topic"})
                                        }
                                        error_id={
                                            blocker() === "new_topic_not_allowed"
                                                ? topic_error_id
                                                : undefined
                                        }
                                        on_input={set_topic}
                                        on_pick={() => undefined}
                                        on_enter={() => {
                                            void submit();
                                        }}
                                    />
                                    {/* As the web app's move dialog, a
                                        button empties the topic. */}
                                    <Show when={can_change_topic() && typed_topic() !== ""}>
                                        <button
                                            type="button"
                                            class="message-move-clear-topic"
                                            aria-label={$t({defaultMessage: "Clear topic"})}
                                            data-tooltip={$t({defaultMessage: "Clear topic"})}
                                            onClick={() => {
                                                set_topic("");
                                                topic_input?.focus();
                                            }}
                                        >
                                            <CloseIcon class="message-move-clear-topic-icon" />
                                        </button>
                                    </Show>
                                </div>
                                <Show when={blocker() === "new_topic_not_allowed"}>
                                    <p id={topic_error_id} class="message-move-error">
                                        {$t({
                                            defaultMessage:
                                                "You are not allowed to start new topics in this channel. Choose an existing topic from the typeahead.",
                                        })}
                                    </p>
                                </Show>
                                <Show when={message !== undefined}>
                                    <label class="message-move-label" for={select_id}>
                                        {$t({defaultMessage: "Which messages should be moved?"})}
                                    </label>
                                    <select
                                        id={select_id}
                                        class="message-move-select"
                                        value={propagate_mode() ?? ""}
                                        disabled={propagate_mode() === undefined}
                                        onChange={(event) => {
                                            const value = event.currentTarget.value;
                                            if (
                                                value === "change_one" ||
                                                value === "change_later" ||
                                                value === "change_all"
                                            ) {
                                                set_chosen_mode(value);
                                                remember_propagate_mode(from, value);
                                            }
                                        }}
                                    >
                                        <option value="change_one">
                                            {$t({defaultMessage: "Move only this message"})}
                                        </option>
                                        <option value="change_later">
                                            {$t({
                                                defaultMessage:
                                                    "Move this and all following messages in this topic",
                                            })}
                                        </option>
                                        <option value="change_all">
                                            {$t({
                                                defaultMessage: "Move all messages in this topic",
                                            })}
                                        </option>
                                    </select>
                                </Show>
                                <Show when={count_text()}>
                                    {(text) => <p class="message-move-count">{text()}</p>}
                                </Show>
                                <label class="message-move-checkbox">
                                    <input
                                        class="message-move-notify-new"
                                        type="checkbox"
                                        checked={notify_new()}
                                        onChange={(event) => {
                                            set_notify_new(event.currentTarget.checked);
                                        }}
                                    />
                                    {$t({defaultMessage: "Send automated notice to new topic"})}
                                </label>
                                <label class="message-move-checkbox">
                                    <input
                                        class="message-move-notify-old"
                                        type="checkbox"
                                        checked={notify_old()}
                                        onChange={(event) => {
                                            set_notify_old(event.currentTarget.checked);
                                        }}
                                    />
                                    {$t({defaultMessage: "Send automated notice to old topic"})}
                                </label>
                                <Show when={error()}>
                                    {(text) => (
                                        <p class="message-move-error" role="alert">
                                            {text()}
                                        </p>
                                    )}
                                </Show>
                                <div class="message-move-buttons">
                                    <button
                                        type="button"
                                        class="message-action-button message-action-button-plain"
                                        onClick={close}
                                    >
                                        {$t({defaultMessage: "Cancel"})}
                                    </button>
                                    <button
                                        type="submit"
                                        class="message-action-button message-action-button-primary message-move-confirm"
                                        disabled={
                                            saving() ||
                                            propagate_mode() === undefined ||
                                            blocker() !== undefined
                                        }
                                    >
                                        {saving()
                                            ? $t({defaultMessage: "Moving…"})
                                            : $t({defaultMessage: "Confirm"})}
                                    </button>
                                </div>
                            </form>
                        </>
                    }
                >
                    {(current) => (
                        <>
                            <DialogHeader title_id={title_id} on_close={close}>
                                {$t({defaultMessage: "Move some messages?"})}
                            </DialogHeader>
                            <PartialMoveText limit={current().limit} />
                            <Show when={error()}>
                                {(text) => (
                                    <p class="message-move-error" role="alert">
                                        {text()}
                                    </p>
                                )}
                            </Show>
                            <div class="message-move-buttons">
                                <button
                                    type="button"
                                    class="message-action-button message-action-button-plain"
                                    onClick={close}
                                >
                                    {$t({defaultMessage: "Cancel"})}
                                </button>
                                <button
                                    ref={(element) => {
                                        queueMicrotask(() => {
                                            element.focus();
                                        });
                                    }}
                                    type="button"
                                    class="message-action-button message-action-button-primary message-move-confirm"
                                    disabled={saving()}
                                    onClick={() => {
                                        void confirm_partial();
                                    }}
                                >
                                    {$t({defaultMessage: "Confirm"})}
                                </button>
                            </div>
                        </>
                    )}
                </Show>
            </div>
        </div>
    );
}

// A modal's title, with the close button that the web app's
// dialog_widget modals have.
export function DialogHeader(props: {
    title_id: string;
    on_close: () => void;
    children: JSX.Element;
}): JSX.Element {
    return (
        <div class="message-move-header">
            <h2 id={props.title_id} class="message-move-title">
                {props.children}
            </h2>
            <button
                type="button"
                class="message-move-close"
                aria-label={$t({defaultMessage: "Close"})}
                data-tooltip={$t({defaultMessage: "Close"})}
                onClick={() => {
                    props.on_close();
                }}
            >
                <CloseIcon class="message-move-close-icon" />
            </button>
        </div>
    );
}

// The dialog of the message the user is moving, if any.
// As the web app's confirm_moving_messages modal.
export function PartialMoveText(props: {limit: MoveTimeLimit}): JSX.Element {
    return (
        <>
            <p class="message-move-partial">
                {$t({
                    defaultMessage:
                        "You do not have permission to move some of the messages in this topic. Contact a moderator to move all messages.",
                })}
            </p>
            <p class="message-move-partial">
                {$t(
                    {
                        defaultMessage:
                            "Do you still want to move the latest {total_messages_allowed_to_move, plural, one {message} other {# messages}}?",
                    },
                    {total_messages_allowed_to_move: props.limit.total_messages_allowed_to_move},
                )}
            </p>
            <p class="message-move-partial">
                {$t(
                    {
                        defaultMessage:
                            "{messages_not_allowed_to_move, plural, one {# message} other {# messages}} will remain in the current topic.",
                    },
                    {
                        messages_not_allowed_to_move:
                            props.limit.total_messages_in_topic -
                            props.limit.total_messages_allowed_to_move,
                    },
                )}
            </p>
        </>
    );
}

export function MoveMessagesDialog(props: {message_actions: MessageActions}): JSX.Element {
    const {state} = use_app();
    const message = (): ChannelMessage | undefined => {
        const id = props.message_actions.moving();
        const found = id === undefined ? undefined : state.messages[id];
        return found?.type === "stream" ? found : undefined;
    };
    return (
        <Show when={message()?.id} keyed>
            {(_id) => (
                <Show when={message()}>
                    {(current) => (
                        <Portal>
                            <MoveForm
                                from={{stream_id: current().stream_id, topic: current().topic}}
                                message={current()}
                                only_topic_edit={false}
                                narrow={props.message_actions.narrow}
                                on_close={props.message_actions.stop_move}
                                on_message_moved={props.message_actions.show_notice}
                            />
                        </Portal>
                    )}
                </Show>
            )}
        </Show>
    );
}
