// What the compose box replies to: the selected message or the narrow,
// for the reply button and the keys r, Enter, R and @, as zulip/zulip's
// compose_closed_ui.ts and compose_reply.ts (Apache-2.0).

import {flush} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {$t} from "../i18n.ts";
import {feed_selection} from "../message_feed/message_selection.ts";
import type {Narrow} from "../narrow_url.ts";
import {open_message} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";
import {contains_no_partial_conversations} from "../state/narrow_filter.ts";
import type {Message} from "../state/types.ts";
import {view_reply_target} from "../views/reply_target.ts";

import {insert_inline} from "./compose_format.ts";
import {reply_options, sender_mention} from "./compose_reply.ts";
import type {ComposeStartOptions} from "./compose_state.ts";
import {apply_selection, textarea_selection} from "./compose_textarea.ts";
import {is_topic_reply_blocked} from "./reply_permission.ts";

export type ComposeReplies = {
    // The conversation that the reply button names and replies to.
    reply_narrow: () => Narrow | undefined;
    reply: () => void;
    // Opens the box for files dropped into the app.
    reply_with_files: () => void;
};

export function create_compose_replies(options: {
    // Undefined in a view that is not a narrow, such as Inbox.
    narrow: () => Narrow | undefined;
    // In such a view, where a message starts without a focused row.
    start_narrow: () => Narrow | undefined;
    is_open: () => boolean;
    // Returns whether the box opened.
    start: (start_options: ComposeStartOptions, narrow?: Narrow) => boolean;
    get_textarea: () => HTMLTextAreaElement | undefined;
}): ComposeReplies {
    const {state, actions} = use_app();

    // What the reply button and r reply to: the narrow, or in Inbox
    // and Recent conversations, the focused row's conversation.
    const reply_target = view_reply_target(state);
    // In a narrow, the reply button names and replies to the selected
    // message's conversation, as Zulip's compose_closed_ui and
    // respond_to_message.
    const selected_message = (): Message | undefined => {
        if (options.narrow() === undefined) {
            return undefined;
        }
        const message_id = feed_selection(state).selected_id();
        return message_id === undefined ? undefined : state.messages[message_id];
    };
    const reply_narrow = (): Narrow | undefined => {
        const message = selected_message();
        if (message === undefined) {
            return options.narrow() ?? reply_target.target();
        }
        if (message.type === "stream") {
            return {kind: "topic", channel_id: message.stream_id, topic: message.topic};
        }
        const others = message.recipient_ids.filter((user_id) => user_id !== state.current_user_id);
        return {kind: "dm", user_ids: others.length > 0 ? others : [state.current_user_id]};
    };
    function reply(): void {
        const message = selected_message();
        if (message !== undefined) {
            reply_to_message(message, "reply_button");
            return;
        }
        const narrow = options.narrow() ?? reply_target.current() ?? options.start_narrow();
        if (is_topic_reply_blocked(narrow, state)) {
            show_reply_not_allowed();
            return;
        }
        // As Zulip's "inbox_nofocus": from a channel's row or its list of
        // topics, the message starts at its topic.
        const is_new_topic = options.narrow() === undefined && narrow?.kind === "channel";
        options.start(
            {
                message_type: narrow?.kind === "dm" ? "dm" : "channel",
                trigger: is_new_topic ? "new_conversation" : "reply_button",
            },
            narrow,
        );
    }

    // r and Enter reply to the selected message, and R to its sender
    // in a direct message, as Zulip's respond_to_message. With no
    // message, r and Enter reply to the narrow, as the reply button.
    // @ replies with a mention of the sender.
    const selection = feed_selection(state);
    async function mark_as_read(message_id: number): Promise<void> {
        try {
            await actions.mark_as_read([message_id]);
        } catch {
            // The feed marks it read once the user sees it.
        }
    }
    // As Zulip's compose_actions, for a reply the user may not send.
    function show_reply_not_allowed(): void {
        hotkey_feedback(state).show({
            title: $t({defaultMessage: "Reply not allowed"}),
            text: $t({
                defaultMessage: "You don't have permission to reply to this conversation.",
            }),
        });
    }

    use_hotkeys({
        keys: ["R", "Enter", "Shift+R", "@"],
        priority: hotkey_priority.compose,
        run(key, event) {
            const narrow = options.narrow();
            // A view that is not a narrow has its own Enter, and no
            // selected message. In Inbox and Recent conversations, r
            // replies to the focused row, and Shift+R and @ to its last
            // message. Without one, as on an Inbox topic row, they
            // reply as r does, as the web app's respond_to_message.
            if (narrow === undefined) {
                if (key === "Enter" || options.is_open() || !reply_target.is_taken()) {
                    return false;
                }
                const message_id = reply_target.message_id();
                const message = message_id === undefined ? undefined : state.messages[message_id];
                if (key === "R" || message === undefined) {
                    reply();
                } else {
                    reply_to_message(message, key);
                }
                return true;
            }
            // Enter on a link or button is the browser's.
            if (
                key === "Enter" &&
                event.target instanceof Element &&
                event.target.closest("a, button, summary, [role='button']") !== null
            ) {
                return false;
            }
            const selected_id = selection.current_id();
            const message = selected_id === undefined ? undefined : state.messages[selected_id];
            if (message === undefined) {
                if (key === "Shift+R" || key === "@") {
                    return false;
                }
                // As Zulip's respond_to_message in an empty view: a
                // topic where the user may not post gets no reply, and
                // in its channel the box opens for another channel.
                if (is_topic_reply_blocked(narrow, state)) {
                    if (key === "R") {
                        show_reply_not_allowed();
                    }
                    return true;
                }
                options.start({
                    message_type: narrow.kind === "dm" ? "dm" : "channel",
                    trigger: "reply_button",
                });
                return true;
            }
            // As the web app's process_enter_key: from a view that may
            // lack parts of the conversation, such as a search, Enter
            // goes to the message there.
            if (key === "Enter" && !contains_no_partial_conversations(narrow)) {
                if (!message.is_local_echo) {
                    open_message(state, message);
                }
                return true;
            }
            if (state.unread_message_ids[message.id] !== undefined && !message.is_local_echo) {
                void mark_as_read(message.id);
            }
            reply_to_message(message, key);
            return true;
        },
    });

    // Replies to a message for r, Shift+R or @, as the web app's
    // respond_to_message and reply_with_mention.
    function reply_to_message(message: Message, key: string): void {
        const opened = options.start({
            ...reply_options(
                message,
                key === "Shift+R" ? "personal" : "conversation",
                state.current_user_id,
            ),
            ...(key === "@" && {keep_composebox_empty: true}),
        });
        if (!opened) {
            // As Zulip, only the r and @ keys say why. The dialog
            // that asks spectators to log in says it for them.
            if (!state.is_spectator && (key === "R" || key === "@")) {
                show_reply_not_allowed();
            }
            return;
        }
        if (key === "@") {
            flush();
            const textarea = options.get_textarea();
            if (textarea?.isConnected === true) {
                apply_selection(
                    textarea,
                    insert_inline(textarea_selection(textarea), sender_mention(message, state)),
                );
            }
        }
    }

    function reply_with_files(): void {
        const selected_id = selection.current_id();
        const message = selected_id === undefined ? undefined : state.messages[selected_id];
        options.start(
            message === undefined
                ? {
                      message_type: options.narrow()?.kind === "dm" ? "dm" : "channel",
                      trigger: "reply_button",
                      keep_composebox_empty: true,
                  }
                : {
                      ...reply_options(message, "conversation", state.current_user_id),
                      keep_composebox_empty: true,
                  },
        );
    }

    return {reply_narrow, reply, reply_with_files};
}
