// The compose box's state: whether it is open, where its message
// goes, and what the user typed. It follows zulip/zulip's
// compose_actions.ts, compose_state.ts and drafts.ts (Apache-2.0),
// including when opening the box restores a draft, and what a narrow
// change does to an open box.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import {asked_to_log_in} from "../login/login_prompt.ts";
import type {Narrow} from "../narrow_url.ts";
import {unresolve_name} from "../resolved_topic.ts";
import {get_channel_info} from "../state/channel_info.ts";
import type {MessagesMoved} from "../state/message_moves.ts";
import {can_post_messages_in_channel} from "../state/message_permissions.ts";
import {can_use_empty_topic, is_empty_topic_only_channel} from "../state/topics_policy.ts";
import type {AppState} from "../state/types.ts";
import {save_open_draft_id, take_open_draft_id} from "../storage/open_draft_storage.ts";

import type {Draft} from "./compose_drafts.ts";
import {compose_drafts} from "./compose_drafts.ts";
import type {ComposeRecipient} from "./compose_recipient.ts";
import {
    narrow_compose_defaults,
    same_recipient,
    same_recipient_exactly,
} from "./compose_recipient.ts";
import {check_dm_permissions_and_get_error_string, dm_recipient_error} from "./compose_validate.ts";

export type ComposeSnapshot = {
    open: boolean;
    recipient: ComposeRecipient;
    content: string;
    // Whether the content is a draft that the box restored, and the
    // user has not edited since.
    is_unedited_restored_draft: boolean;
};

// What opened the compose box, which decides what it starts with
// and what gets focus, as Zulip's opts.trigger.
export type ComposeTrigger =
    // The reply button of the closed compose box.
    | "reply_button"
    // The "Start new conversation" button.
    | "new_conversation"
    // The "New direct message" button.
    | "new_direct_message"
    // A channel's "Start a new topic" button in the left sidebar,
    // Zulip's "clear topic button".
    | "new_topic_button"
    // The c and x keyboard shortcuts.
    | "compose_hotkey"
    // Replying to a message: the r, R and Enter keyboard shortcuts
    // for the selected message, or quoting it.
    | "message_reply"
    // Forwarding messages, which asks where to.
    | "forward_message"
    // Quoting messages of several conversations.
    | "quote_messages"
    // Going to a direct message narrow.
    | "narrow"
    // Restoring a draft from the drafts view.
    | "restore_draft"
    // Taking a scheduled message back to the box.
    | "scheduled_message"
    // The user card's "Send direct message" and mention items.
    | "user_card"
    // The "start the conversation" link of an empty narrow.
    | "empty_feed_message";

export type ComposeStartOptions = {
    message_type: "channel" | "dm";
    trigger: ComposeTrigger;
    channel_id?: number | undefined;
    topic?: string;
    user_ids?: number[];
    content?: string;
    // Leaves the box empty rather than restoring a draft.
    keep_composebox_empty?: boolean;
    // The draft that `content` comes from, which the box's edits
    // then update.
    draft_id?: string;
};

// The field that should get focus.
export type ComposeFocus = "channel" | "topic" | "dm" | "content";

// What code outside the compose box, such as quoting a message, asks
// the box to do: open, as its own buttons open it, focus a field of a
// message that the code opened itself, insert a block or inline
// syntax at the cursor of its textarea, or replace text in it.
export type ComposeRequest =
    | {kind: "start"; options: ComposeStartOptions}
    | {kind: "focus"; field: ComposeFocus}
    | {kind: "insert_block"; text: string}
    | {kind: "insert_inline"; text: string}
    | {kind: "replace"; text: string; replacement: string};

// The form of a message being edited, for what goes into the field
// that the user wrote in last.
export type MessageEditor = {
    insert_block: (text: string) => void;
    replace: (text: string, replacement: string) => void;
    toggle_preview: () => void;
};

// The topic an open compose box was addressed to before it moved.
export type MovedFrom = {channel_id: number; topic: string};

// A message as it was when the server was asked to schedule it.
export type MessageToSchedule = {draft_id: string; draft: Draft};

type ContentToKeep = (is_leaving: boolean) => string | undefined;

export type ComposeController = {
    // Reactive.
    snapshot: Accessor<ComposeSnapshot>;
    // Reactive: another number for each message that the box has had.
    message_number: Accessor<number>;
    // Whether the box is open now, before a flush shows it in
    // snapshot.
    is_open: () => boolean;
    // Reactive: whether the user is in the topic field, where an empty
    // topic may only be one they have not typed yet.
    topic_focused: Accessor<boolean>;
    set_topic_focused: (focused: boolean) => void;
    // Returns the field to focus, or undefined where the box stays
    // closed, as for a reply in an archived channel.
    start: (options: ComposeStartOptions, narrow: Narrow | undefined) => ComposeFocus | undefined;
    // Calls the function before saving the message for later, and says
    // whether it leaves the box. It returns what to save instead of the
    // content, if anything. Returns a function that removes it.
    set_content_to_keep: (get_content: ContentToKeep) => () => void;
    // Closes the box, saving its content as a draft.
    cancel: () => void;
    // Calls the listener when closing the box, or opening it to
    // another conversation, saves changes that the user has not been
    // told about, as Zulip's draft_notify. Returns a function that
    // removes the listener.
    on_saved_as_draft: (listener: () => void) => () => void;
    // Updates the box for a new narrow, as Zulip's
    // compose_actions.on_narrow. Returns the field to focus when it
    // opened the box. At a message, as from a link to it, the user is
    // there to read, so the box neither opens nor follows the narrow.
    on_narrow: (narrow: Narrow | undefined, at_message?: boolean) => ComposeFocus | undefined;
    // Makes the next narrow close the box, saving it as a draft, as
    // Zulip's force_close for the p key, so that going through unread
    // direct messages does not open it.
    close_on_next_narrow: () => void;
    // Makes the next narrow leave the box as it is and focus its
    // message, as Zulip's narrow_to_compose_target trigger.
    keep_open_on_next_narrow: () => void;
    set_content: (content: string) => void;
    // The user edited the recipient.
    set_recipient: (recipient: ComposeRecipient) => void;
    // Saves the message as a draft while it is sent, and empties the
    // box. Returns the draft's id, undefined if the box is closed.
    start_sending: () => string | undefined;
    // Saves the message as a draft while the server is asked to
    // schedule it. It stays in the box until the server has it, as in
    // Zulip. Returns undefined if the box is closed.
    start_scheduling: () => MessageToSchedule | undefined;
    // Whether the box still has just that message, rather than more
    // text, or another message.
    is_in_box: (message: MessageToSchedule) => boolean;
    // The message from start_scheduling is scheduled. What the user
    // made of its draft meanwhile stays.
    scheduled: (message: MessageToSchedule) => void;
    // Keeps text as another draft to the same recipient. Returns its id.
    save_other_draft: (content: string) => string;
    // Opens a draft in the box, unless it is gone.
    open_draft: (draft_id: string) => void;
    // Keeps the message as a draft and empties the box, which then
    // restores no draft until the narrow changes, as Zulip's
    // prevent_draft_restoring, so that the user can send several
    // messages to a conversation that has a draft.
    start_new_message: () => void;
    // Saves the box's message, however short, for the user's next
    // session in this tab to open, or else one that was being sent.
    save_for_next_session: () => void;
    // Opens the box with what the last session saved, if anything.
    restore_from_last_session: () => void;
    // Drafts, and the open box, follow a topic whose messages move,
    // as Zulip's drafts.rename_stream_recipient and message_events.
    follow_move: (move: MessagesMoved) => void;
    // Reactive: where the box was addressed to, after someone else
    // moved that topic, until the box gets another recipient.
    moved_from: Accessor<MovedFrom | undefined>;
    // Reactive: the conversation the app moved to when the user sent
    // a message to it from another view, until they send another.
    jumped_to: Accessor<Narrow | undefined>;
    set_jumped_to: (conversation: Narrow) => void;
    // Reactive: whether the box was opened to reply to a message of
    // the view the user is still in.
    is_reply: Accessor<boolean>;
    // The message from start_scheduling failed, so its draft is
    // restored the next time the box opens to its recipient.
    scheduling_failed: (draft_id: string) => void;
    // Passes a request to the compose box, which handles it at once.
    // Without a compose box on screen, nothing happens. Returns
    // whether a compose box took it.
    request: (request: ComposeRequest) => boolean;
    // As request, but without a compose box on screen, the next one
    // to show handles it, such as after going from a view without one
    // to a narrow.
    request_when_shown: (request: ComposeRequest) => void;
    // The compose box takes requests until the returned function
    // runs.
    handle_requests: (handler: (request: ComposeRequest) => void) => () => void;
    // The open edit form whose field had the focus after the compose
    // box, if any, as Zulip's last_focused_compose_type_input.
    last_editor: () => MessageEditor | undefined;
    set_last_editor: (editor: MessageEditor | undefined) => void;
};

// Zulip saves only messages longer than this, unless forced.
const minimum_message_length_to_save_draft = 2;

// Whether closing the box would keep its message as a draft.
export function has_savable_content(content: string): boolean {
    return content.length > minimum_message_length_to_save_draft;
}

// Opens the box with a draft, which the box's edits then update.
export function draft_compose_options(draft_id: string, draft: Draft): ComposeStartOptions {
    const base = {trigger: "restore_draft", content: draft.content, draft_id} as const;
    return draft.kind === "channel"
        ? {...base, message_type: "channel", channel_id: draft.channel_id, topic: draft.topic}
        : {...base, message_type: "dm", user_ids: draft.user_ids};
}

function draft_recipient(recipient: ComposeRecipient): ComposeRecipient {
    return recipient.kind === "channel"
        ? {kind: "channel", channel_id: recipient.channel_id, topic: recipient.topic}
        : {kind: "dm", user_ids: [...recipient.user_ids]};
}

function create_compose_controller(state: AppState): ComposeController {
    const drafts = compose_drafts(state);
    // Plain data, so that the logic reads its own writes at once; the
    // signal tells the UI.
    let open = false;
    let recipient: ComposeRecipient = {kind: "channel", channel_id: undefined, topic: ""};
    let content = "";
    let draft_id: string | undefined;
    let recipient_edited_manually = false;
    let is_content_unedited_restored_draft = false;
    let force_close_on_narrow = false;
    let keep_open_on_narrow = false;
    // The next narrow shows the message the user just sent.
    let follow_sent_message = false;
    // Whether opening the box may restore a draft, as Zulip's
    // can_restore_drafts.
    let can_restore_drafts = true;
    let request_handler: ((request: ComposeRequest) => void) | undefined;
    // Whether the draft has changes saved as the user typed, which
    // Zulip saves without notice, as its autosave does.
    let has_unannounced_changes = false;
    const saved_as_draft_listeners = new Set<() => void>();
    let pending_request: ComposeRequest | undefined;
    let get_content_to_keep: ContentToKeep | undefined;
    let current_message = 0;
    let last_editor: MessageEditor | undefined;

    const [snapshot, set_snapshot] = createSignal<ComposeSnapshot>({
        open,
        recipient,
        content,
        is_unedited_restored_draft: is_content_unedited_restored_draft,
    });
    const [moved_from, set_moved_from] = createSignal<MovedFrom | undefined>(undefined);
    const [is_reply, set_is_reply] = createSignal(false);
    const [topic_focused, set_topic_focused] = createSignal(false);
    const [jumped_to, set_jumped_to] = createSignal<Narrow | undefined>(undefined);
    const [message_number, set_message_number] = createSignal(0);
    function publish(): void {
        set_message_number(current_message);
        set_snapshot({
            open,
            recipient: draft_recipient(recipient),
            content,
            is_unedited_restored_draft: is_content_unedited_restored_draft,
        });
    }

    function has_novel_message_content(): boolean {
        return content !== "" && !is_content_unedited_restored_draft;
    }

    // As Zulip's drafts.update_draft.
    function update_draft(
        options: {
            force_save?: boolean;
            is_sending_saving?: boolean;
            is_scheduling?: boolean;
        } = {},
    ): string | undefined {
        if (draft_id !== undefined && drafts.get(draft_id) === undefined) {
            // The draft was deleted while restored in the box.
            draft_id = undefined;
        }
        // A saved draft stays saved when it gets short, unless empty.
        const force_save = options.force_save ?? (draft_id !== undefined && content.length > 0);
        if (!open || !(force_save || has_savable_content(content))) {
            if (draft_id !== undefined) {
                drafts.delete([draft_id]);
                draft_id = undefined;
            }
            return undefined;
        }
        const old_draft = draft_id === undefined ? undefined : drafts.get(draft_id);
        const draft: Draft = {
            ...draft_recipient(recipient),
            content,
            updated_at: Date.now(),
            is_sending_saving: options.is_sending_saving ?? old_draft?.is_sending_saving ?? false,
            ...((options.is_scheduling ?? old_draft?.is_scheduling) === true && {
                is_scheduling: true,
            }),
        };
        if (draft_id !== undefined) {
            drafts.edit(draft_id, draft);
            return draft_id;
        }
        draft_id = drafts.add(draft);
        return draft_id;
    }

    // Makes a draft that was being sent an ordinary one again.
    function stop_sending(sending_draft_id: string): void {
        const draft = drafts.get(sending_draft_id);
        if (draft !== undefined) {
            drafts.edit(sending_draft_id, {
                ...draft,
                is_sending_saving: false,
                is_scheduling: false,
            });
        }
    }

    function finish_content(is_leaving: boolean): void {
        if (open) {
            content = get_content_to_keep?.(is_leaving) ?? content;
        }
    }

    // As Zulip's update_draft without no_notify.
    function save_draft_with_notice(): void {
        finish_content(true);
        if (update_draft() !== undefined && has_unannounced_changes) {
            for (const listener of saved_as_draft_listeners) {
                listener();
            }
        }
        has_unannounced_changes = false;
    }

    // As Zulip's drafts.get_last_restorable_draft_based_on_compose_state.
    function last_restorable_draft(): [string, Draft] | undefined {
        if (recipient.kind === "dm" && recipient.user_ids.length === 0) {
            return undefined;
        }
        if (recipient.kind === "channel" && recipient.channel_id === undefined) {
            return undefined;
        }
        let latest: [string, Draft] | undefined;
        for (const [id, draft] of Object.entries(drafts.get_all())) {
            if (
                !draft.is_sending_saving &&
                // The conversation shows it already.
                draft.failed_to_send !== true &&
                same_recipient(draft, recipient) &&
                (latest === undefined || draft.updated_at > latest[1].updated_at)
            ) {
                latest = [id, draft];
            }
        }
        return latest;
    }

    function clear_box(): void {
        current_message += 1;
        content = "";
        draft_id = undefined;
        is_content_unedited_restored_draft = false;
        recipient_edited_manually = false;
        has_unannounced_changes = false;
        set_moved_from(undefined);
        set_is_reply(false);
    }

    function follow_move(move: MessagesMoved): void {
        const {from, to} = move;
        // Moving a single message leaves its topic where it was.
        if (move.propagate_mode === "change_one") {
            return;
        }
        const old_place: ComposeRecipient = {
            kind: "channel",
            channel_id: from.stream_id,
            topic: from.topic,
        };
        for (const [id, draft] of Object.entries(drafts.get_all())) {
            if (draft.kind === "channel" && same_recipient(draft, old_place)) {
                drafts.edit(id, {...draft, channel_id: to.stream_id, topic: to.topic});
            }
        }
        if (
            !open ||
            !same_recipient_exactly(recipient, old_place) ||
            state.archived_channels[to.stream_id] !== undefined
        ) {
            return;
        }
        recipient = {kind: "channel", channel_id: to.stream_id, topic: to.topic};
        // Resolving a topic, or the user's own move, needs no notice,
        // nor does a box with nothing in it.
        const is_news =
            content !== "" &&
            move.user_id !== state.current_user_id &&
            (from.stream_id !== to.stream_id ||
                unresolve_name(from.topic) !== unresolve_name(to.topic));
        set_moved_from(is_news ? {channel_id: from.stream_id, topic: from.topic} : undefined);
        publish();
    }

    // As Zulip's compose_ui get_focus_area.
    function focus_area(trigger: ComposeTrigger): ComposeFocus {
        if (trigger === "forward_message") {
            return recipient.kind === "channel" ? "channel" : "dm";
        }
        // The part of the recipient that the messages do not share.
        if (trigger === "quote_messages" && recipient.kind === "channel") {
            return recipient.channel_id === undefined ? "channel" : "topic";
        }
        if (recipient.kind === "channel") {
            if (recipient.channel_id === undefined) {
                return "channel";
            }
            const channel = get_channel_info(state, recipient.channel_id);
            if (recipient.topic === "" && !can_use_empty_topic(state, channel)) {
                return "topic";
            }
            // As Zulip, a new topic starts at its topic, unless it has
            // one or the channel has only the empty topic.
            if (trigger === "new_topic_button" && recipient.topic === "") {
                return is_empty_topic_only_channel(channel, state.realm) ? "content" : "topic";
            }
            // Without other topics, the topic field is disabled.
            return (trigger === "new_conversation" || trigger === "compose_hotkey") &&
                !is_empty_topic_only_channel(channel, state.realm)
                ? "topic"
                : "content";
        }
        // An error in the recipients disables the message field.
        return recipient.user_ids.length === 0 ||
            dm_recipient_error(recipient.user_ids, state) !== undefined
            ? "dm"
            : "content";
    }

    function start(
        options: ComposeStartOptions,
        narrow: Narrow | undefined,
    ): ComposeFocus | undefined {
        if (asked_to_log_in(state)) {
            return undefined;
        }
        const opts = {
            channel_id: undefined,
            topic: "",
            user_ids: [],
            ...narrow_compose_defaults(narrow, state),
            ...options,
        };
        // The c and x keys and the new conversation buttons don't
        // assume a topic or direct message recipients.
        if (
            opts.trigger === "compose_hotkey" ||
            opts.trigger === "new_conversation" ||
            opts.trigger === "new_direct_message"
        ) {
            opts.topic = "";
            opts.user_ids = [];
        }
        // As Zulip's compose_actions.start, a reply where the user may
        // not post, such as in an archived channel, leaves the box
        // closed. A new topic there starts without a channel.
        const can_post = (channel_id: number): boolean => {
            const channel = get_channel_info(state, channel_id);
            return channel !== undefined && can_post_messages_in_channel(state, channel);
        };
        if (
            opts.message_type === "channel" &&
            opts.channel_id !== undefined &&
            opts.topic !== "" &&
            !can_post(opts.channel_id)
        ) {
            cancel();
            return undefined;
        }
        const channels = Object.values(state.channels);
        const [only_channel] = channels;
        if (
            channels.length === 1 &&
            only_channel !== undefined &&
            (opts.trigger === "new_conversation" ||
                (opts.trigger === "compose_hotkey" && opts.message_type === "channel"))
        ) {
            opts.channel_id = only_channel.stream_id;
        }

        const new_recipient: ComposeRecipient =
            opts.message_type === "dm"
                ? {kind: "dm", user_ids: [...opts.user_ids]}
                : opts.channel_id !== undefined && can_post(opts.channel_id)
                  ? {kind: "channel", channel_id: opts.channel_id, topic: opts.topic}
                  : {kind: "channel", channel_id: undefined, topic: ""};

        // Opening the box to another conversation, or with other
        // content, saves what it had as a draft first.
        if (
            open &&
            (!same_recipient_exactly(recipient, new_recipient) || opts.content !== undefined)
        ) {
            save_draft_with_notice();
            clear_box();
        }
        recipient = new_recipient;
        open = true;
        set_is_reply(opts.trigger === "message_reply");

        let new_content = opts.content;
        let restoring_draft = false;
        if (
            new_content === undefined &&
            can_restore_drafts &&
            opts.keep_composebox_empty !== true &&
            content === ""
        ) {
            const last_draft = last_restorable_draft();
            if (last_draft !== undefined) {
                restoring_draft = true;
                draft_id = last_draft[0];
                // A space separates the draft from what the user
                // types next.
                new_content = `${last_draft[1].content} `;
            }
        }
        if (new_content !== undefined) {
            current_message += 1;
            content = new_content;
        }
        if (opts.draft_id !== undefined) {
            draft_id = opts.draft_id;
            const draft = drafts.get(draft_id);
            if (draft?.failed_to_send === true) {
                // It is in the box now, rather than in its conversation.
                drafts.edit(draft_id, {...draft, failed_to_send: false});
            }
        }
        is_content_unedited_restored_draft = restoring_draft;
        publish();
        return focus_area(opts.trigger);
    }

    function cancel(): void {
        if (!open) {
            return;
        }
        save_draft_with_notice();
        clear_box();
        open = false;
        publish();
    }

    function on_narrow(narrow: Narrow | undefined, at_message = false): ComposeFocus | undefined {
        const is_for_reading = at_message && !follow_sent_message;
        follow_sent_message = false;
        can_restore_drafts = true;
        set_is_reply(false);
        if (force_close_on_narrow) {
            force_close_on_narrow = false;
            cancel();
            return undefined;
        }
        if (keep_open_on_narrow) {
            keep_open_on_narrow = false;
            return open ? "content" : undefined;
        }
        if (narrow?.kind === "topic" && !is_for_reading) {
            if (!open) {
                return undefined;
            }
            if (recipient.kind !== "channel" || recipient.channel_id !== narrow.channel_id) {
                if (!has_novel_message_content() && !recipient_edited_manually) {
                    cancel();
                }
                return undefined;
            }
            const has_topic =
                recipient.topic !== "" ||
                can_use_empty_topic(state, get_channel_info(state, narrow.channel_id));
            if ((has_topic && content !== "") || recipient_edited_manually) {
                return undefined;
            }
            // The box has the narrow's channel, and is empty or has no
            // topic, so it follows the narrow's topic.
            recipient = {kind: "channel", channel_id: narrow.channel_id, topic: narrow.topic};
            update_draft();
            publish();
            return undefined;
        }
        if (open && (has_novel_message_content() || recipient_edited_manually)) {
            return undefined;
        }
        if (narrow?.kind === "dm" && !is_for_reading) {
            // Not where the user may not write, either.
            if (
                narrow_compose_defaults(narrow, state).user_ids === undefined ||
                check_dm_permissions_and_get_error_string(narrow.user_ids, state) !== undefined
            ) {
                cancel();
                return undefined;
            }
            return start({message_type: "dm", trigger: "narrow"}, narrow);
        }
        // The user is reading, so the box closes to leave room for
        // messages.
        cancel();
        return undefined;
    }

    return {
        snapshot,
        message_number,
        is_open: () => open,
        start,
        cancel,
        on_saved_as_draft(listener) {
            saved_as_draft_listeners.add(listener);
            return () => {
                saved_as_draft_listeners.delete(listener);
            };
        },
        set_content_to_keep(get_content) {
            get_content_to_keep = get_content;
            return () => {
                if (get_content_to_keep === get_content) {
                    get_content_to_keep = undefined;
                }
            };
        },
        on_narrow,
        close_on_next_narrow() {
            force_close_on_narrow = true;
        },
        keep_open_on_next_narrow() {
            keep_open_on_narrow = true;
        },
        set_content(new_content) {
            content = new_content;
            is_content_unedited_restored_draft = false;
            has_unannounced_changes = update_draft() !== undefined;
            publish();
        },
        set_recipient(new_recipient) {
            recipient = draft_recipient(new_recipient);
            recipient_edited_manually = true;
            set_moved_from(undefined);
            has_unannounced_changes = update_draft() !== undefined;
            publish();
        },
        start_sending() {
            // Even short messages the user tried to send are saved,
            // so that a failed one is never lost.
            const sending_draft_id = update_draft({
                force_save: true,
                is_sending_saving: true,
                is_scheduling: false,
            });
            current_message += 1;
            content = "";
            draft_id = undefined;
            is_content_unedited_restored_draft = false;
            recipient_edited_manually = false;
            has_unannounced_changes = false;
            set_moved_from(undefined);
            set_jumped_to(undefined);
            publish();
            return sending_draft_id;
        },
        start_scheduling() {
            const saved_id = update_draft({
                force_save: true,
                is_sending_saving: true,
                is_scheduling: true,
            });
            const draft = saved_id === undefined ? undefined : drafts.get(saved_id);
            return saved_id === undefined || draft === undefined
                ? undefined
                : {draft_id: saved_id, draft};
        },
        is_in_box: (message) =>
            open &&
            draft_id === message.draft_id &&
            content === message.draft.content &&
            same_recipient_exactly(message.draft, recipient),
        scheduled(message) {
            if (drafts.get(message.draft_id)?.content === message.draft.content) {
                drafts.delete([message.draft_id]);
            } else {
                stop_sending(message.draft_id);
            }
        },
        save_for_next_session() {
            finish_content(false);
            const saved_id = open && content !== "" ? update_draft({force_save: true}) : undefined;
            if (saved_id !== undefined) {
                save_open_draft_id(state.current_user_id, saved_id);
            }
        },
        restore_from_last_session() {
            const saved_id = take_open_draft_id(state.current_user_id);
            const draft = saved_id === undefined ? undefined : drafts.get(saved_id);
            if (saved_id === undefined || draft === undefined) {
                return;
            }
            start(draft_compose_options(saved_id, draft), undefined);
            keep_open_on_narrow = true;
        },
        follow_move,
        moved_from,
        is_reply,
        topic_focused,
        set_topic_focused(focused) {
            set_topic_focused(focused);
        },
        jumped_to,
        set_jumped_to(conversation) {
            follow_sent_message = true;
            set_jumped_to(conversation);
        },
        save_other_draft: (other_content) =>
            drafts.add({
                ...draft_recipient(recipient),
                content: other_content,
                updated_at: Date.now(),
                is_sending_saving: false,
            }),
        open_draft(id) {
            const draft = drafts.get(id);
            if (draft !== undefined) {
                start(draft_compose_options(id, draft), undefined);
            }
        },
        start_new_message() {
            finish_content(true);
            update_draft();
            clear_box();
            can_restore_drafts = false;
            publish();
        },
        scheduling_failed: stop_sending,
        request(request) {
            if (request_handler === undefined) {
                return false;
            }
            request_handler(request);
            return true;
        },
        request_when_shown(request) {
            if (request_handler === undefined) {
                pending_request = request;
            } else {
                request_handler(request);
            }
        },
        last_editor: () => last_editor,
        set_last_editor(editor) {
            last_editor = editor;
        },
        handle_requests(handler) {
            request_handler = handler;
            if (pending_request !== undefined) {
                const request = pending_request;
                pending_request = undefined;
                // The box handles it once it has finished showing.
                queueMicrotask(() => {
                    if (request_handler === handler) {
                        handler(request);
                    }
                });
            }
            return () => {
                if (request_handler === handler) {
                    request_handler = undefined;
                }
            };
        },
    };
}

const controllers_by_state = new WeakMap<AppState, ComposeController>();

// The compose box's controller for a session's state, shared by
// every component of the session.
export function compose_controller(state: AppState): ComposeController {
    let controller = controllers_by_state.get(state);
    if (controller === undefined) {
        controller = create_compose_controller(state);
        controllers_by_state.set(state, controller);
    }
    return controller;
}
