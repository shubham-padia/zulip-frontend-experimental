// Moving messages to another topic or channel, as the move modal
// that zulip/zulip's web/src/stream_popover.ts
// build_move_topic_to_stream_popover opens (Apache-2.0): from a
// message, which of its topic's messages move; from a topic, the
// whole topic. See https://zulip.com/help/move-content-to-another-topic
// and https://zulip.com/help/move-content-to-another-channel.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, createUniqueId, untrack} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {ChannelChoice, ChannelChoiceList} from "../channels/channel_choice_list.tsx";
import {ChannelTile} from "../channels/channel_tile.tsx";
import {TopicInput} from "../compose/topic_input.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {NotedField} from "../controls/noted_field.tsx";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {FormDialog} from "../layout/dialog.tsx";
import {is_touch_screen} from "../layout/media_query.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {
    MOVE_LIMIT_BUFFER_SECONDS,
    can_move_topic,
    channels_for_move,
    is_channel_editable,
    is_topic_editable,
    user_can_move_messages_within_channel,
} from "../state/message_permissions.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {can_use_empty_topic} from "../state/topics_policy.ts";
import type {AppState, ChannelInfo, ChannelMessage, MessageMove} from "../state/types.ts";
import {use_channel_subscribers} from "../state/use_channel_subscribers.ts";
import {$t_jsx} from "../t_jsx.tsx";
import {get_final_topic_display_name} from "../topics.ts";

import type {MessageActions} from "./message_actions.ts";
import type {MessagePlacement, PropagateMode, TopicRef} from "./message_move.ts";
import {
    default_propagate_mode,
    merges_topics,
    moved_message_count,
    placement_in_view,
    remember_propagate_mode,
    unsubscribed_participants,
} from "./message_move.ts";
import {create_move_destination} from "./move_destination.ts";
import {
    MovedCount,
    PartialMoveText,
    UnsubscribedParticipantsWarning,
} from "./move_messages_notes.tsx";
import {create_move_submission} from "./move_submission.ts";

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
};

// As the web app, says where one message went, with a link.
function show_message_moved(state: AppState, to: TopicRef): void {
    const place: Narrow = {kind: "topic", channel_id: to.stream_id, topic: to.topic};
    hotkey_feedback(state).show({
        kind: "done",
        text: () =>
            $t_jsx(
                {defaultMessage: "Message moved to <z-link></z-link>."},
                {
                    "z-link": () => (
                        <a href={narrow_to_hash(place, make_narrow_url_context(state))}>
                            {`#${get_channel_info(state, to.stream_id)?.name ?? ""} › ${get_final_topic_display_name(to.topic, state.realm)}`}
                        </a>
                    ),
                },
            ),
    });
}

function PropagateModeSelect(props: {
    // Undefined while the message's place in its topic is not known.
    mode: PropagateMode | undefined;
    on_change: (mode: PropagateMode) => void;
}): JSX.Element {
    return (
        <select
            aria-label={$t({defaultMessage: "Which messages should be moved?"})}
            class="field-input message-move-select"
            value={props.mode ?? ""}
            disabled={props.mode === undefined}
            onChange={(event) => {
                const value = event.currentTarget.value;
                if (value === "change_one" || value === "change_later" || value === "change_all") {
                    props.on_change(value);
                }
            }}
        >
            <option value="change_one">{$t({defaultMessage: "Move only this message"})}</option>
            <option value="change_later">
                {$t({
                    defaultMessage: "Move this and all following messages in this topic",
                })}
            </option>
            <option value="change_all">
                {$t({
                    defaultMessage: "Move all messages in this topic",
                })}
            </option>
        </select>
    );
}

function is_in_field(element: Element | null): boolean {
    return element instanceof HTMLInputElement || element instanceof HTMLSelectElement;
}

// Where the messages go, beside their topic, whatever part of the list
// of channels is in view.
function ChosenChannel(props: {channel: ChannelInfo}): JSX.Element {
    return (
        <div class="message-move-row message-move-chosen-channel">
            <span class="field-label">{$t({defaultMessage: "Channel"})}</span>
            <span class="message-move-chosen-channel-name">
                <ChannelTile channel={props.channel} class="message-move-chosen-channel-tile" />
                <span dir="auto">{props.channel.name}</span>
            </span>
        </div>
    );
}

// The channel of messages that the user may only move within it.
function FixedChannel(props: {channel: ChannelInfo}): JSX.Element {
    return (
        <div class="message-move-fixed-channel">
            <div class="message-move-channel">
                <ChannelChoice
                    channel={props.channel}
                    note={$t({defaultMessage: "It is here now"})}
                />
            </div>
            <p class="message-move-channel-reason">
                {$t({
                    defaultMessage:
                        "You do not have permission to move messages to another channel in this organization.",
                })}
            </p>
        </div>
    );
}

export function MoveForm(props: MoveFormProps): JSX.Element {
    const {state, actions} = use_app();
    const topic_note_id = createUniqueId();
    // As the web app's modal, the dialog keeps what it knew when it
    // opened: the messages, the user's permissions and where the
    // message was.
    const {
        from,
        message,
        message_id,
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
            message_id: message?.id,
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
                      user_can_move_messages_within_channel(state, from_channel)
                    : is_topic_editable(state, message, MOVE_LIMIT_BUFFER_SECONDS),
            initial_placement:
                message === undefined || props.narrow === undefined
                    ? undefined
                    : placement_in_view(props.narrow, state, message),
        };
    });

    const destination = create_move_destination({from, from_channel, can_change_topic_here});
    const {channel, channel_id, channel_topics, can_change_topic, typed_topic, new_topic, blocker} =
        destination;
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
    const {saving, error, set_error, partial, submit_move, confirm_partial} =
        create_move_submission({from, message_id, on_moved});
    let channel_filter: HTMLInputElement | undefined;
    let topic_input: HTMLInputElement | undefined;
    let topic_row: HTMLDivElement | undefined;
    const opener = document.activeElement;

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
    const moved_count = (): {count: number; exact: boolean} | undefined => {
        const mode = propagate_mode();
        return mode === undefined
            ? undefined
            : moved_message_count(narrow, state, from, mode, message_id);
    };
    const title = (): string => {
        const topic = get_final_topic_display_name(from.topic, state.realm);
        if (message !== undefined) {
            return $t({defaultMessage: "Move messages from “{topic}”"}, {topic});
        }
        return only_topic_edit
            ? $t({defaultMessage: "Rename “{topic}”"}, {topic})
            : $t({defaultMessage: "Move “{topic}”"}, {topic});
    };
    const submit_label = (): string => {
        if (message !== undefined) {
            return $t({defaultMessage: "Move messages"});
        }
        return only_topic_edit
            ? $t({defaultMessage: "Rename topic"})
            : $t({defaultMessage: "Move topic"});
    };
    const topic_note = (): string | undefined => {
        if (blocker() === "empty_topic") {
            return $t(
                {
                    defaultMessage:
                        "Sending messages to the {empty_topic_display_name} topic is not allowed in this channel.",
                },
                {empty_topic_display_name: get_final_topic_display_name("", state.realm)},
            );
        }
        if (blocker() === "new_topic_not_allowed") {
            return $t({
                defaultMessage:
                    "You are not allowed to start new topics in this channel. Choose an existing topic from the typeahead.",
            });
        }
        return merges()
            ? $t({
                  defaultMessage:
                      "You are moving messages to a topic that already exists. Messages from these topics will be combined.",
              })
            : undefined;
    };
    const channels = createMemo(() => (can_change_channel ? channels_for_move(state, from) : []));
    // Someone may archive the chosen channel, or take the user's access
    // to it, while the dialog is open.
    const is_channel_gone = (): boolean =>
        can_change_channel && channels().every((channel) => channel.stream_id !== channel_id());
    const new_channel_id = (): number | undefined =>
        channel_id() === from.stream_id ? undefined : channel_id();
    const is_topic_wrong = (): boolean =>
        blocker() === "empty_topic" || blocker() === "new_topic_not_allowed";

    // As the web app, a message whose place the view on screen
    // cannot tell is placed by the server.
    if (message_id !== undefined && initial_placement === undefined) {
        void (async () => {
            try {
                const {is_oldest, is_newest} = await actions.get_topic_placement(
                    from.stream_id,
                    from.topic,
                    message_id,
                );
                set_placement(is_oldest ? "first" : is_newest ? "last" : "intermediate");
            } catch {
                set_placement("intermediate");
            }
        })();
    }
    // Who loses track of the conversation when it goes to another
    // channel.
    use_channel_subscribers(() => (channel_id() === from.stream_id ? [] : [channel_id()]));
    const unsubscribed_ids = createMemo((): number[] => {
        const mode = propagate_mode();
        return mode === undefined
            ? []
            : unsubscribed_participants(state, {
                  from,
                  to_channel_id: channel_id(),
                  mode,
                  message_id,
              });
    });

    function change_topic(topic: string): void {
        set_error(undefined);
        destination.set_topic(topic);
    }

    async function subscribe_participants(): Promise<void> {
        set_error(undefined);
        try {
            await actions.subscribe_users_to_channel(channel_id(), unsubscribed_ids());
            // The button goes away with the warning, and its focus with it.
            if (!is_in_field(document.activeElement)) {
                focus_topic();
            }
        } catch (error_) {
            set_error(error_text(error_, $t({defaultMessage: "Failed to subscribe participants"})));
        }
    }

    // As the web app, the topic has the focus, at its end. On a touch
    // screen, the keyboard would cover the channels.
    function focus_topic(): void {
        if (can_change_channel && is_touch_screen()) {
            return;
        }
        if (topic_input !== undefined && !topic_input.disabled) {
            topic_input.focus();
            topic_input.setSelectionRange(topic_input.value.length, topic_input.value.length);
        } else {
            channel_filter?.focus();
        }
    }

    // In a low window, a new note would push the field that the user is
    // in under the footer, or be there itself.
    createEffect(
        () => ({note: topic_note(), warns: unsubscribed_ids().length > 0}),
        () => {
            if (topic_row?.contains(document.activeElement) === true) {
                topic_row.scrollIntoView?.({block: "nearest"});
            }
        },
    );

    function on_moved(move: MessageMove): void {
        props.on_close();
        if (move.propagate_mode === "change_one" && message !== undefined) {
            show_message_moved(state, {
                stream_id: move.stream_id ?? from.stream_id,
                topic: move.topic,
            });
        }
    }

    async function submit(): Promise<void> {
        const mode = propagate_mode();
        if (saving() || mode === undefined || blocker() !== undefined || is_channel_gone()) {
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
        await submit_move(move);
    }

    return (
        <Show
            when={partial()}
            fallback={
                <FormDialog
                    class="message-move-dialog"
                    title={title()}
                    submit_label={submit_label()}
                    busy_label={saving() ? $t({defaultMessage: "Moving…"}) : undefined}
                    submit_disabled={
                        propagate_mode() === undefined ||
                        blocker() !== undefined ||
                        is_channel_gone()
                    }
                    on_submit={submit}
                    keep_open
                    error={
                        error() ??
                        (is_channel_gone()
                            ? $t({
                                  defaultMessage:
                                      "This channel is no longer available. Choose another one.",
                              })
                            : undefined)
                    }
                    on_open={focus_topic}
                    opener={opener}
                    footer_extra={
                        <Show when={moved_count()}>
                            {(moved) => <MovedCount count={moved().count} exact={moved().exact} />}
                        </Show>
                    }
                    on_close={props.on_close}
                >
                    <Show when={!only_topic_edit}>
                        <Show
                            when={can_change_channel}
                            fallback={
                                <Show when={channel()}>
                                    {(current) => <FixedChannel channel={current()} />}
                                </Show>
                            }
                        >
                            <ChannelChoiceList
                                label={$t({defaultMessage: "New channel"})}
                                channels={channels()}
                                selected_id={new_channel_id()}
                                present_id={from.stream_id}
                                filter_ref={(element) => {
                                    channel_filter = element;
                                }}
                                on_select={(id) => {
                                    set_error(undefined);
                                    destination.choose_channel(id);
                                    focus_topic();
                                }}
                            />
                        </Show>
                    </Show>
                    <div class="message-move-fields">
                        <Show when={unsubscribed_ids().length > 0 && !is_channel_gone()}>
                            <UnsubscribedParticipantsWarning
                                user_ids={unsubscribed_ids()}
                                channel={channel()}
                                single_message={propagate_mode() === "change_one"}
                                on_subscribe={() => {
                                    void subscribe_participants();
                                }}
                            />
                        </Show>
                        <Show when={message !== undefined}>
                            <PropagateModeSelect
                                mode={propagate_mode()}
                                on_change={(mode) => {
                                    set_error(undefined);
                                    set_chosen_mode(mode);
                                    remember_propagate_mode(from, mode);
                                }}
                            />
                        </Show>
                        <Show when={can_change_channel && channel()}>
                            {(current) => <ChosenChannel channel={current()} />}
                        </Show>
                        <div
                            ref={(element) => {
                                topic_row = element;
                            }}
                            class="message-move-row message-move-topic-row"
                        >
                            <span class="field-label" aria-hidden="true">
                                {$t({defaultMessage: "Topic"})}
                            </span>
                            <NotedField
                                class="message-move-topic-field"
                                kind={is_topic_wrong() ? "error" : "warning"}
                                note_id={topic_note_id}
                                has_note={topic_note() !== undefined}
                                note={topic_note()}
                            >
                                <div class="message-move-topic-input">
                                    <TopicInput
                                        ref={(element) => {
                                            topic_input = element;
                                        }}
                                        channel_id={channel_id()}
                                        value={typed_topic() ?? from.topic}
                                        topics={channel_topics()}
                                        disabled={!can_change_topic()}
                                        placeholder={
                                            can_use_empty_topic(state, channel(), channel_topics())
                                                ? get_final_topic_display_name("", state.realm)
                                                : $t({defaultMessage: "Topic"})
                                        }
                                        error_id={is_topic_wrong() ? topic_note_id : undefined}
                                        note_id={
                                            topic_note() === undefined ? undefined : topic_note_id
                                        }
                                        on_input={change_topic}
                                        on_pick={() => undefined}
                                        on_enter={() => {
                                            void submit();
                                        }}
                                    />
                                    {/* As the web app's move dialog, a
                                            button empties the topic. */}
                                    <Show when={can_change_topic() && typed_topic() !== ""}>
                                        <IconButton
                                            class="message-move-clear-topic"
                                            label={$t({defaultMessage: "Clear topic"})}
                                            icon={CloseIcon}
                                            onClick={() => {
                                                change_topic("");
                                                topic_input?.focus();
                                            }}
                                        />
                                    </Show>
                                </div>
                            </NotedField>
                        </div>
                        <div class="message-move-notices">
                            <label class="message-move-checkbox">
                                <input
                                    class="field-checkbox message-move-notify-old"
                                    type="checkbox"
                                    checked={notify_old()}
                                    onChange={(event) => {
                                        set_notify_old(event.currentTarget.checked);
                                    }}
                                />
                                {$t({defaultMessage: "Send automated notice to old topic"})}
                            </label>
                            <label class="message-move-checkbox">
                                <input
                                    class="field-checkbox"
                                    type="checkbox"
                                    checked={notify_new()}
                                    onChange={(event) => {
                                        set_notify_new(event.currentTarget.checked);
                                    }}
                                />
                                {$t({defaultMessage: "Send automated notice to new topic"})}
                            </label>
                        </div>
                    </div>
                </FormDialog>
            }
        >
            {(current) => (
                <FormDialog
                    class="message-move-dialog"
                    title={$t({defaultMessage: "Move some messages?"})}
                    submit_label={$t({defaultMessage: "Confirm"})}
                    on_submit={confirm_partial}
                    keep_open
                    error={error()}
                    opener={opener}
                    on_close={props.on_close}
                >
                    <PartialMoveText limit={current().limit} />
                </FormDialog>
            )}
        </Show>
    );
}

// The dialog of the message the user is moving, if any.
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
                            />
                        </Portal>
                    )}
                </Show>
            )}
        </Show>
    );
}
