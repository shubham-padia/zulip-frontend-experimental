// The ← shortcut, which edits the user's last message in the feed,
// as zulip/zulip's web/src/message_edit.ts edit_last_sent_message,
// with hotkey.ts's left_arrow and compose_state.ts's
// focus_in_empty_compose (Apache-2.0). In the web app, ← works in
// an empty compose box, too, where it is not a cursor movement.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createSignal, createUniqueId, onSettled} from "solid-js";

import type {ComposeSnapshot} from "../compose/compose_state.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {hotkey_priority, is_typing_target, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t, $t_parts} from "../i18n.ts";
import {is_content_editable} from "../state/message_permissions.ts";
import type {AppState, Message} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";

// As edit_last_sent_message: the web app still offers the edit this
// long after the time limit passed, as the server allows.
const EDIT_LIMIT_BUFFER_SECONDS = 5;

// As message_list_data.get_last_message_sent_by_me: the feed's last
// message from the user, whether or not they may edit it.
export function last_message_sent_by_me(
    state: Pick<AppState, "messages" | "current_user_id">,
    message_ids: readonly number[],
): Message | undefined {
    for (let index = message_ids.length - 1; index >= 0; index -= 1) {
        const message = state.messages[message_ids[index]!];
        if (message?.sender_id === state.current_user_id) {
            return message;
        }
    }
    return undefined;
}

export type EditLastMessage =
    // Edit the message.
    | {kind: "edit"; message_id: number}
    // Ask first, since selecting the message marks the unread
    // messages between the selected one and it as read.
    | {kind: "confirm"; message_id: number; unread_count: number};

// What ← does in a feed: as edit_last_sent_message, nothing unless
// the user may edit their last message there, such as a poll or a
// message past the time limit.
export function edit_last_message(
    state: AppState,
    options: {
        message_ids: readonly number[];
        selected_id: number | undefined;
        // Whether selecting a message marks those passed as read.
        marks_as_read: boolean;
    },
): EditLastMessage | undefined {
    const message = last_message_sent_by_me(state, options.message_ids);
    if (
        message === undefined ||
        message.submessages.length > 0 ||
        !is_content_editable(state, message, EDIT_LIMIT_BUFFER_SECONDS)
    ) {
        return undefined;
    }
    const {selected_id} = options;
    if (selected_id !== undefined && selected_id < message.id && options.marks_as_read) {
        const unread_count = options.message_ids.filter(
            (id) =>
                selected_id < id && id < message.id && state.unread_message_ids[id] !== undefined,
        ).length;
        if (unread_count > 0) {
            return {kind: "confirm", message_id: message.id, unread_count};
        }
    }
    return {kind: "edit", message_id: message.id};
}

// As compose_state.focus_in_empty_compose: whether the focus is in
// an open, empty compose box, where ← is not for moving the cursor.
// In a recipient field, that field must be empty, too.
export function focus_in_empty_compose(compose: ComposeSnapshot, focused: Element | null): boolean {
    if (
        !compose.open ||
        compose.content !== "" ||
        focused === null ||
        focused.closest(".compose") === null
    ) {
        return false;
    }
    const {recipient} = compose;
    if (focused.classList.contains("compose-textarea")) {
        return true;
    }
    if (focused.classList.contains("topic-input")) {
        return recipient.kind === "channel" && recipient.topic === "";
    }
    if (focused.closest(".dm-recipient-pills") !== null) {
        return recipient.kind === "dm" && recipient.user_ids.length === 0;
    }
    if (focused.classList.contains("channel-picker-button")) {
        return recipient.kind === "channel" && recipient.channel_id === undefined;
    }
    return false;
}

function ConfirmEditDialog(props: {
    unread_count: number;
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
                    class="message-move-dialog edit-last-message-confirm"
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
                        {$t({defaultMessage: "Edit your last message?"})}
                    </h2>
                    <p class="message-move-partial">
                        {$t_parts<JSX.Element>(
                            {
                                defaultMessage:
                                    "Scrolling to your last message will mark <b>{num_unread}</b> unread messages as read. Would you like to scroll to that message and edit it?",
                            },
                            {
                                num_unread: props.unread_count,
                                b: (chunks) => <b>{chunks}</b>,
                            },
                        )}
                    </p>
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

// Handles ← (and Shift+←, as in the web app) while the feed is
// mounted, and shows the question before marking messages as read.
export function EditLastMessageHotkey(props: {
    state: AppState;
    message_actions: MessageActions;
    message_ids: () => readonly number[];
    marks_as_read: () => boolean;
    // Selects the message and scrolls it into view, marking the
    // messages passed as read, as the web app's select_id.
    select_and_scroll: (message_id: number) => void;
}): JSX.Element {
    const compose = compose_controller(props.state);
    const [confirming, set_confirming] = createSignal<
        {message_id: number; unread_count: number} | undefined
    >(undefined);

    function start_edit(message_id: number): void {
        props.select_and_scroll(message_id);
        // As the web app, which closes the compose box to edit.
        compose.cancel();
        props.message_actions.start_edit(message_id);
        // The form takes the focus when it opens; one already open
        // takes it here.
        queueMicrotask(() => {
            document
                .querySelector<HTMLTextAreaElement>(
                    `.message-row[data-message-id="${CSS.escape(String(message_id))}"] .message-edit-textarea`,
                )
                ?.focus();
        });
    }

    function edit_last(): boolean {
        const target = edit_last_message(props.state, {
            message_ids: props.message_ids(),
            selected_id: props.message_actions.selected_id(),
            marks_as_read: props.marks_as_read(),
        });
        if (target?.kind === "edit") {
            start_edit(target.message_id);
        } else if (target?.kind === "confirm") {
            set_confirming({message_id: target.message_id, unread_count: target.unread_count});
        }
        return true;
    }

    use_hotkeys({
        keys: ["ArrowLeft", "Shift+ArrowLeft"],
        priority: hotkey_priority.feed,
        while_typing: true,
        run() {
            const focused = document.activeElement;
            // While typing, ← moves the cursor, but in an empty
            // compose box.
            if (is_typing_target(focused)) {
                return focus_in_empty_compose(compose.snapshot(), focused) && edit_last();
            }
            // The compose box's formatting buttons move along with ←.
            if (focused !== null && focused.closest(".compose-toolbar") !== null) {
                return false;
            }
            return edit_last();
        },
    });

    return (
        <Show when={confirming()}>
            {(current) => (
                <ConfirmEditDialog
                    unread_count={current().unread_count}
                    on_cancel={() => {
                        set_confirming(undefined);
                    }}
                    on_confirm={() => {
                        const {message_id} = current();
                        set_confirming(undefined);
                        start_edit(message_id);
                    }}
                />
            )}
        </Show>
    );
}
