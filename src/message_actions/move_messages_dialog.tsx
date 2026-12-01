// Moving messages to another topic or channel, as the "Move
// messages" modal that Zulip's stream_popover.ts opens from the
// message actions popover: the new channel and topic, which messages
// of the topic move, and the automated notices to send.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createSignal, createUniqueId, onSettled} from "solid-js";

import {ChannelPicker} from "../compose/channel_picker.tsx";
import {TopicInput} from "../compose/topic_input.tsx";
import {$t} from "../i18n.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {is_channel_editable, is_topic_editable} from "../state/message_permissions.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, ChannelMessage, MessageMove} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";
import {error_text} from "./message_actions.ts";

type PropagateMode = MessageMove["propagate_mode"];

// As the web app's message_edit, the notices default to what the
// user last chose.
let notify_new_thread_default = true;
let notify_old_thread_default = false;

// As the web app's get_message_placement_in_conversation: which
// messages move by default follows where the message is among the
// topic's messages this client has.
export function default_propagate_mode(message: ChannelMessage, state: AppState): PropagateMode {
    const topic = message.topic.toLowerCase();
    const ids = Object.values(state.messages)
        .filter(
            (other) =>
                other.type === "stream" &&
                !other.is_local_echo &&
                other.stream_id === message.stream_id &&
                other.topic.toLowerCase() === topic,
        )
        .map((other) => other.id);
    if (message.id <= Math.min(...ids)) {
        return "change_all";
    }
    if (message.id >= Math.max(...ids)) {
        return "change_one";
    }
    return "change_later";
}

// As the web app after a move from the message actions popover: a
// view of the old topic follows the messages that moved to the new
// one, replacing the view when the whole topic moved.
export function follow_moved_topic(
    narrow: Narrow,
    from: {stream_id: number; topic: string},
    move: MessageMove,
    state: AppState,
): void {
    if (
        move.propagate_mode === "change_one" ||
        narrow.kind !== "topic" ||
        narrow.channel_id !== from.stream_id ||
        narrow.topic.toLowerCase() !== from.topic.toLowerCase()
    ) {
        return;
    }
    const hash = narrow_to_hash(
        {kind: "topic", channel_id: move.stream_id ?? from.stream_id, topic: move.topic},
        make_narrow_url_context(state),
    );
    if (move.propagate_mode === "change_all") {
        window.location.replace(hash);
    } else {
        window.location.assign(hash);
    }
}

function topic_display_name(topic: string, state: AppState): string {
    return topic === "" ? state.realm.realm_empty_topic_display_name : topic;
}

export type MoveFormProps = {
    // Where the messages are. The form keeps the first value, since
    // their events change the messages once they move.
    from: {stream_id: number; topic: string};
    // The message to move, with the others that the propagate mode
    // names, or a function that finds one when the user confirms.
    message_id: number | (() => Promise<number | undefined>);
    can_change_channel: boolean;
    can_change_topic: boolean;
    // Which messages move by default, or undefined to move the whole
    // topic without asking, as the web app's "Move topic" modal.
    default_propagate_mode: PropagateMode | undefined;
    // The narrow on screen, which follows the moved messages, if
    // this client shows one.
    narrow: Narrow | undefined;
    on_close: () => void;
};

export function MoveForm(props: MoveFormProps): JSX.Element {
    const {state, actions} = use_app();
    const title_id = createUniqueId();
    const select_id = createUniqueId();
    const from = {...props.from};
    const can_change_channel = props.can_change_channel;
    const can_change_topic = props.can_change_topic;
    const whole_topic = props.default_propagate_mode === undefined;
    const [channel_id, set_channel_id] = createSignal(from.stream_id);
    const [topic, set_topic] = createSignal(from.topic);
    const [propagate_mode, set_propagate_mode] = createSignal<PropagateMode>(
        props.default_propagate_mode ?? "change_all",
    );
    const [notify_new, set_notify_new] = createSignal(notify_new_thread_default);
    const [notify_old, set_notify_old] = createSignal(notify_old_thread_default);
    const [saving, set_saving] = createSignal(false);
    const [error, set_error] = createSignal<string | undefined>(undefined);
    let dialog: HTMLDivElement | undefined;
    let first_field: HTMLElement | undefined;
    const opener = document.activeElement;

    const unchanged = (): boolean =>
        channel_id() === from.stream_id && topic().trim() === from.topic;

    onSettled(() => {
        first_field?.focus();
    });

    function close(): void {
        props.on_close();
        if (opener instanceof HTMLElement && opener.isConnected) {
            opener.focus();
        }
    }

    async function submit(): Promise<void> {
        if (saving() || unchanged()) {
            return;
        }
        const move: MessageMove = {
            topic: topic().trim(),
            stream_id: channel_id() === from.stream_id ? undefined : channel_id(),
            propagate_mode: propagate_mode(),
            send_notification_to_old_thread: notify_old(),
            send_notification_to_new_thread: notify_new(),
        };
        notify_new_thread_default = notify_new();
        notify_old_thread_default = notify_old();
        set_saving(true);
        set_error(undefined);
        try {
            const message_id =
                typeof props.message_id === "number" ? props.message_id : await props.message_id();
            if (message_id === undefined) {
                set_error($t({defaultMessage: "There are no messages in this topic."}));
                return;
            }
            await actions.move_messages(message_id, move);
            props.on_close();
            if (props.narrow !== undefined) {
                follow_moved_topic(props.narrow, from, move, state);
            }
        } catch (error_) {
            set_error(error_text(error_, $t({defaultMessage: "Could not move the messages."})));
        } finally {
            set_saving(false);
        }
    }

    // The focus stays in the dialog, as in a modal.
    function on_keydown(event: KeyboardEvent): void {
        if (event.key === "Escape" && !event.defaultPrevented) {
            event.preventDefault();
            event.stopPropagation();
            close();
            return;
        }
        if (event.key !== "Tab" || dialog === undefined) {
            return;
        }
        const focusable = [
            ...dialog.querySelectorAll<HTMLElement>(
                "button:not(:disabled), input:not(:disabled), select:not(:disabled)",
            ),
        ].filter((element) => element.tabIndex >= 0);
        const first = focusable[0];
        const last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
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
                <h2 id={title_id} class="message-move-title">
                    {whole_topic
                        ? can_change_channel
                            ? $t({defaultMessage: "Move topic"})
                            : $t({defaultMessage: "Rename topic"})
                        : $t({defaultMessage: "Move messages"})}
                </h2>
                <p class="message-move-from">
                    {$t(
                        {defaultMessage: "From #{channel} › {topic}"},
                        {
                            channel: state.channels[from.stream_id]?.name ?? "",
                            topic: topic_display_name(from.topic, state),
                        },
                    )}
                </p>
                <form
                    class="message-move-form"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void submit();
                    }}
                >
                    <div class="message-move-destination">
                        <Show when={can_change_channel}>
                            <ChannelPicker
                                ref={(element) => {
                                    first_field ??= element;
                                }}
                                channel_id={channel_id()}
                                on_select={set_channel_id}
                            />
                        </Show>
                        <Show
                            when={can_change_topic}
                            fallback={
                                <span class="message-move-topic-fixed">
                                    {topic_display_name(from.topic, state)}
                                </span>
                            }
                        >
                            <TopicInput
                                ref={(element) => {
                                    first_field = element;
                                }}
                                channel_id={channel_id()}
                                value={topic()}
                                on_input={set_topic}
                                on_enter={() => {
                                    void submit();
                                }}
                            />
                        </Show>
                    </div>
                    <Show when={!whole_topic}>
                        <label class="message-move-label" for={select_id}>
                            {$t({defaultMessage: "Which messages should be moved?"})}
                        </label>
                        <select
                            id={select_id}
                            class="message-move-select"
                            value={propagate_mode()}
                            onChange={(event) => {
                                const value = event.currentTarget.value;
                                if (
                                    value === "change_one" ||
                                    value === "change_later" ||
                                    value === "change_all"
                                ) {
                                    set_propagate_mode(value);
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
                                {$t({defaultMessage: "Move all messages in this topic"})}
                            </option>
                        </select>
                    </Show>
                    <label class="message-move-checkbox">
                        <input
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
                            disabled={saving() || unchanged()}
                        >
                            {saving()
                                ? $t({defaultMessage: "Moving…"})
                                : $t({defaultMessage: "Confirm"})}
                        </button>
                    </div>
                </form>
            </div>
        </div>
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
                                message_id={current().id}
                                can_change_channel={is_channel_editable(state, current())}
                                can_change_topic={is_topic_editable(state, current())}
                                default_propagate_mode={default_propagate_mode(current(), state)}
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
