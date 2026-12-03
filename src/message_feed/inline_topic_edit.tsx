// Renaming a topic in place, from its recipient header's pencil, as
// zulip/zulip's web/src/message_edit.ts start_inline_topic_edit and
// try_save_inline_topic_edit (Apache-2.0): Enter saves, Escape
// cancels. The whole topic moves, without automated notices. See
// https://zulip.com/help/rename-a-topic.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createSignal, createUniqueId, onSettled, untrack} from "solid-js";

import type {MoveTimeLimit} from "../api/messages.ts";
import {move_time_limit_of} from "../api/messages.ts";
import {can_use_empty_topic} from "../compose/compose_validate.ts";
import {TopicInput} from "../compose/topic_input.tsx";
import {$t} from "../i18n.ts";
import {CheckIcon, CloseIcon} from "../icons.tsx";
import {error_text} from "../message_actions/message_actions.ts";
import {move_blocker} from "../message_actions/message_move.ts";
import {PartialMoveText} from "../message_actions/move_messages_dialog.tsx";
import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import type {ChannelMessage, MessageMove} from "../state/types.ts";

// A question before the rename goes on, in the move dialog's frame.
function ConfirmDialog(props: {
    title: string;
    children: JSX.Element;
    saving: boolean;
    on_confirm: () => void;
    on_cancel: () => void;
}): JSX.Element {
    const title_id = createUniqueId();
    let confirm: HTMLButtonElement | undefined;
    onSettled(() => {
        confirm?.focus();
    });
    return (
        <Portal>
            <div
                class="message-move-scrim"
                onClick={(event) => {
                    if (event.target === event.currentTarget) {
                        props.on_cancel();
                    }
                }}
            >
                <div
                    class="message-move-dialog topic-edit-confirm"
                    role="alertdialog"
                    aria-modal="true"
                    aria-labelledby={title_id}
                    onKeyDown={(event) => {
                        if (event.key === "Escape") {
                            event.preventDefault();
                            event.stopPropagation();
                            props.on_cancel();
                        }
                    }}
                >
                    <h2 id={title_id} class="message-move-title">
                        {props.title}
                    </h2>
                    {props.children}
                    <div class="message-move-buttons">
                        <button
                            type="button"
                            class="message-action-button message-action-button-plain"
                            onClick={() => {
                                props.on_cancel();
                            }}
                        >
                            {$t({defaultMessage: "Cancel"})}
                        </button>
                        <button
                            ref={(element) => {
                                confirm = element;
                            }}
                            type="button"
                            class="message-action-button message-action-button-primary message-move-confirm"
                            disabled={props.saving}
                            onClick={() => {
                                props.on_confirm();
                            }}
                        >
                            {$t({defaultMessage: "Confirm"})}
                        </button>
                    </div>
                </div>
            </div>
        </Portal>
    );
}

export function InlineTopicEdit(props: {
    message: ChannelMessage;
    on_done: () => void;
    // Tells the user of a failure.
    on_error: (text: string) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    // The topic as it was when the edit started.
    const {from, message_id} = untrack(() => ({
        from: {stream_id: props.message.stream_id, topic: props.message.topic},
        message_id: props.message.id,
    }));
    const [topic, set_topic] = createSignal(from.topic);
    const [invalid, set_invalid] = createSignal(false);
    const [saving, set_saving] = createSignal(false);
    const [confirming, set_confirming] = createSignal<
        {kind: "merge"; topic: string} | {kind: "partial"; limit: MoveTimeLimit} | undefined
    >(undefined);
    let input: HTMLInputElement | undefined;

    const channel = (): ReturnType<typeof get_channel_info> =>
        get_channel_info(state, from.stream_id);
    const channel_topics = (): string[] | undefined =>
        state.topics[from.stream_id]?.map((summary) => summary.topic);
    const blocker = (): ReturnType<typeof move_blocker> =>
        move_blocker(state, {
            from,
            channel_id: from.stream_id,
            typed_topic: topic(),
            channel_topics: channel_topics(),
        });

    onSettled(() => {
        input?.focus();
        input?.select();
    });

    function move_of(new_topic: string): MessageMove {
        return {
            topic: new_topic,
            stream_id: undefined,
            propagate_mode: "change_all",
            send_notification_to_old_thread: false,
            send_notification_to_new_thread: false,
        };
    }

    async function save(id: number, move: MessageMove): Promise<void> {
        set_saving(true);
        try {
            await actions.move_messages(id, move);
            props.on_done();
        } catch (error) {
            const limit = move_time_limit_of(error);
            if (limit !== undefined && move.propagate_mode === "change_all") {
                set_confirming({kind: "partial", limit});
                return;
            }
            set_confirming(undefined);
            props.on_error(error_text(error, $t({defaultMessage: "Could not rename the topic."})));
        } finally {
            set_saving(false);
        }
    }

    // As try_save_inline_topic_edit.
    function try_save(): void {
        if (saving()) {
            return;
        }
        const new_topic = topic().trim();
        switch (blocker()) {
            case "unchanged":
                props.on_done();
                return;
            case "empty_topic":
                set_invalid(true);
                input?.focus();
                return;
            case "new_topic_not_allowed":
                return;
            case undefined:
                break;
        }
        // The web app asks before joining a topic of the same name;
        // a change of case is only a rename.
        if (channel_topics()?.includes(new_topic) === true) {
            set_confirming({kind: "merge", topic: new_topic});
            return;
        }
        void save(message_id, move_of(new_topic));
    }

    const topic_name = (name: string): string =>
        name === "" ? state.realm.realm_empty_topic_display_name : name;

    return (
        <form
            class="recipient-header-topic-edit"
            onSubmit={(event) => {
                event.preventDefault();
                try_save();
            }}
            // Keys in the form are the form's, not the feed's hotkeys.
            onKeyDown={(event) => {
                if (event.key === "Escape" && !event.defaultPrevented) {
                    event.preventDefault();
                    props.on_done();
                }
                event.stopPropagation();
            }}
        >
            <TopicInput
                ref={(element) => {
                    input = element;
                }}
                channel_id={from.stream_id}
                value={topic()}
                label={$t({defaultMessage: "New topic"})}
                placement="below"
                disabled={saving()}
                placeholder={
                    can_use_empty_topic(channel(), state.realm)
                        ? state.realm.realm_empty_topic_display_name
                        : $t({defaultMessage: "Topic"})
                }
                error_id={invalid() ? "" : undefined}
                on_input={(value) => {
                    set_topic(value);
                    set_invalid(false);
                }}
                on_pick={() => undefined}
                on_enter={try_save}
            />
            <button
                type="submit"
                class="recipient-header-control topic-edit-save"
                aria-label={$t({defaultMessage: "Save"})}
                data-tooltip={
                    blocker() === "new_topic_not_allowed"
                        ? $t({
                              defaultMessage:
                                  "You are not allowed to start new topics in this channel. Choose an existing topic from the typeahead.",
                          })
                        : $t({defaultMessage: "Save"})
                }
                disabled={
                    saving() || blocker() === "new_topic_not_allowed" || blocker() === "empty_topic"
                }
            >
                <CheckIcon class="recipient-header-control-icon" />
            </button>
            <button
                type="button"
                class="recipient-header-control topic-edit-cancel"
                aria-label={$t({defaultMessage: "Cancel"})}
                data-tooltip={$t({defaultMessage: "Cancel"})}
                onClick={() => {
                    props.on_done();
                }}
            >
                <CloseIcon class="recipient-header-control-icon" />
            </button>
            <Show when={confirming()} keyed>
                {(value) =>
                    value.kind === "merge" ? (
                        <ConfirmDialog
                            title={$t({defaultMessage: "Merge with another topic?"})}
                            saving={saving()}
                            on_cancel={() => {
                                set_confirming(undefined);
                                input?.focus();
                            }}
                            on_confirm={() => {
                                void save(message_id, move_of(value.topic));
                            }}
                        >
                            <p class="message-move-partial">
                                {$t(
                                    {
                                        defaultMessage:
                                            "The topic {topic} already exists in this channel. Are you sure you want to combine messages from these topics? This cannot be undone.",
                                    },
                                    {topic: topic_name(value.topic)},
                                )}
                            </p>
                        </ConfirmDialog>
                    ) : (
                        <ConfirmDialog
                            title={$t({defaultMessage: "Move some messages?"})}
                            saving={saving()}
                            on_cancel={() => {
                                set_confirming(undefined);
                                props.on_done();
                            }}
                            on_confirm={() => {
                                void save(value.limit.first_message_id_allowed_to_move, {
                                    ...move_of(topic().trim()),
                                    propagate_mode: "change_later",
                                });
                            }}
                        >
                            <PartialMoveText limit={value.limit} />
                        </ConfirmDialog>
                    )
                }
            </Show>
        </form>
    );
}
