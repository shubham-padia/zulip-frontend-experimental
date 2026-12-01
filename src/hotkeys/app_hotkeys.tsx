// The keyboard shortcuts that act on the whole app rather than on one
// part of it, as in zulip/zulip's web/src/hotkey.ts (Apache-2.0):
// going to the next unread conversation or the direct message feed,
// narrowing to the selected message's conversation, the drafts, the
// shortcuts overlay, and Esc when nothing else takes it.

import "./app_hotkeys.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, onSettled} from "solid-js";

import {compose_controller} from "../compose/compose_state.ts";
import {drafts_hash} from "../drafts/drafts_data.ts";
import {$t} from "../i18n.ts";
import {feed_selection} from "../message_feed/message_selection.ts";
import type {Narrow} from "../narrow_url.ts";
import {channel_topic_list_hash, narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, Message} from "../state/types.ts";

import {hotkey_priority, is_typing_target, use_hotkeys} from "./hotkey_dispatcher.ts";
import {KeyboardShortcutsDialog, keyboard_shortcuts_overlay} from "./keyboard_shortcuts.tsx";
import {next_unread_direct_message, next_unread_topic} from "./next_unread.ts";

// How long a "You're done!" notice shows.
const FEEDBACK_DURATION_MS = 4000;

type Feedback = {title: string; text: string};

// The narrow of a message's conversation, or of its channel, as
// Zulip's narrow_by_topic and narrow_by_recipient.
export function message_narrow(
    message: Message,
    scope: "conversation" | "channel",
    current_user_id: number,
): Narrow {
    if (message.type === "private") {
        const others = message.recipient_ids.filter((user_id) => user_id !== current_user_id);
        return {kind: "dm", user_ids: others.length > 0 ? others : [current_user_id]};
    }
    return scope === "channel"
        ? {kind: "channel", channel_id: message.stream_id}
        : {kind: "topic", channel_id: message.stream_id, topic: message.topic};
}

// Where s goes from a narrow, as Zulip's toggle_conversation_view:
// from a topic to its channel, from a direct message conversation
// nowhere, and from elsewhere to the selected message's
// conversation.
export function toggle_conversation_narrow(
    narrow: Narrow | undefined,
    message: Message,
    current_user_id: number,
): Narrow | undefined {
    if (narrow?.kind === "topic") {
        return message_narrow(message, "channel", current_user_id);
    }
    if (narrow?.kind === "dm") {
        return undefined;
    }
    return message_narrow(message, "conversation", current_user_id);
}

function go_to(narrow: Narrow, state: AppState): void {
    window.location.hash = narrow_to_hash(narrow, make_narrow_url_context(state));
}

export function AppHotkeys(props: {narrow: Narrow | undefined}): JSX.Element {
    const {state} = use_app();
    const selection = feed_selection(state);
    const shortcuts_overlay = keyboard_shortcuts_overlay(state);
    // The first unread message of topics the user left with n while
    // they still had unread messages, as Zulip's
    // topics_kept_unread_by_user.
    const kept_unread = new Set<number>();

    const [feedback, set_feedback] = createSignal<Feedback | undefined>(undefined);
    let feedback_timer: ReturnType<typeof setTimeout> | undefined;
    function show_feedback(text: string): void {
        clearTimeout(feedback_timer);
        set_feedback({title: $t({defaultMessage: "You're done!"}), text});
        feedback_timer = setTimeout(() => {
            set_feedback(undefined);
        }, FEEDBACK_DURATION_MS);
    }
    onSettled(() => () => {
        clearTimeout(feedback_timer);
    });

    function selected_message(): Message | undefined {
        const selected_id = selection.current_id();
        return selected_id === undefined ? undefined : state.messages[selected_id];
    }

    use_hotkeys({
        keys: ["N", "Shift+N", "P", "Shift+P", "S", "Y", "A", "D", "?"],
        priority: hotkey_priority.app,
        run(key) {
            switch (key) {
                case "N":
                case "Shift+N": {
                    const only_followed_topics = key === "Shift+N";
                    const next = next_unread_topic(state, props.narrow, kept_unread, {
                        only_followed_topics,
                    });
                    if (next === undefined) {
                        show_feedback(
                            only_followed_topics
                                ? $t({
                                      defaultMessage:
                                          "You have no unread messages in followed topics.",
                                  })
                                : $t({defaultMessage: "You have no more unread topics."}),
                        );
                        return true;
                    }
                    go_to({kind: "topic", channel_id: next.channel_id, topic: next.topic}, state);
                    return true;
                }
                case "P": {
                    const user_ids = next_unread_direct_message(state, props.narrow);
                    if (user_ids === undefined) {
                        show_feedback(
                            $t({defaultMessage: "You have no more unread direct messages."}),
                        );
                        return true;
                    }
                    // As Zulip's force_close: going through unread
                    // conversations does not open the compose box.
                    compose_controller(state).close_on_next_narrow();
                    go_to({kind: "dm", user_ids}, state);
                    return true;
                }
                case "Shift+P":
                    go_to(
                        {kind: "filter", terms: [{operator: "is", operand: "dm", negated: false}]},
                        state,
                    );
                    return true;
                case "S": {
                    const message = selected_message();
                    const narrow =
                        message === undefined
                            ? undefined
                            : toggle_conversation_narrow(
                                  props.narrow,
                                  message,
                                  state.current_user_id,
                              );
                    if (narrow === undefined) {
                        return false;
                    }
                    go_to(narrow, state);
                    return true;
                }
                case "Y": {
                    // As the web app's list_of_channel_topics: the
                    // selected message's channel, or with none, the
                    // narrow's.
                    const narrow = props.narrow;
                    const message = selected_message();
                    const channel_id =
                        message === undefined
                            ? narrow?.kind === "channel" || narrow?.kind === "topic"
                                ? narrow.channel_id
                                : undefined
                            : message.type === "stream"
                              ? message.stream_id
                              : undefined;
                    if (narrow === undefined || channel_id === undefined) {
                        return false;
                    }
                    window.location.hash = channel_topic_list_hash(
                        channel_id,
                        make_narrow_url_context(state),
                    );
                    return true;
                }
                case "A":
                    go_to({kind: "combined_feed"}, state);
                    return true;
                case "D":
                    window.location.hash = drafts_hash;
                    return true;
                default:
                    shortcuts_overlay.set_open(true);
                    return true;
            }
        },
    });

    // Esc, when nothing else took it: it leaves a text field, and
    // otherwise goes to the home view, unless the user turned that
    // off. This client's home view is the combined feed.
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.fallback,
        while_typing: true,
        run() {
            const focused = document.activeElement;
            if (is_typing_target(focused) && focused instanceof HTMLElement) {
                focused.blur();
                return true;
            }
            if (
                !state.user_settings.web_escape_navigates_to_home_view ||
                props.narrow?.kind === "combined_feed"
            ) {
                return false;
            }
            go_to({kind: "combined_feed"}, state);
            return true;
        },
    });

    return (
        <>
            <KeyboardShortcutsDialog overlay={shortcuts_overlay} />
            <div class="hotkey-feedback-region" role="status" aria-live="polite">
                <Show when={feedback()}>
                    {(current) => (
                        <div class="hotkey-feedback">
                            <span class="hotkey-feedback-title">{current().title}</span>
                            <span class="hotkey-feedback-text">{current().text}</span>
                        </div>
                    )}
                </Show>
            </div>
        </>
    );
}
