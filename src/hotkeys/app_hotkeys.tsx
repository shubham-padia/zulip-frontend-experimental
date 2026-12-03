// The keyboard shortcuts that act on the whole app rather than on one
// part of it, as in zulip/zulip's web/src/hotkey.ts (Apache-2.0):
// going to the next unread conversation or to a view, narrowing to
// the selected message's conversation, the drafts, the shortcuts
// overlay, and Esc when nothing else takes it.

import "./app_hotkeys.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, onSettled} from "solid-js";

import {compose_controller} from "../compose/compose_state.ts";
import {drafts_hash} from "../drafts/drafts_data.ts";
import {InfoOverlayDialog, info_overlay} from "../help/info_overlay.tsx";
import {$t} from "../i18n.ts";
import {feed_selection} from "../message_feed/message_selection.ts";
import {message_hash} from "../message_link.ts";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {channel_topic_list_hash, narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, Message} from "../state/types.ts";
import type {ViewKind} from "../views/view_title.tsx";

import {adjacent_channel_id, narrow_channel_id} from "./channel_cycle.ts";
import {DeprecationNoticeDialog, maybe_show_deprecation_notice} from "./deprecation_notice.tsx";
import {hotkey_priority, is_typing_target, use_hotkeys} from "./hotkey_dispatcher.ts";
import {next_unread_direct_message, next_unread_topic} from "./next_unread.ts";

// The direct message feed's term, as Shift+P narrows to it.
const direct_messages_term: NarrowCanonicalTerm = {operator: "is", operand: "dm", negated: false};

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

export function AppHotkeys(props: {
    narrow: Narrow | undefined;
    view?: ViewKind | undefined;
}): JSX.Element {
    const {state} = use_app();
    const selection = feed_selection(state);
    const overlay = info_overlay(state);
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
        keys: ["N", "Shift+N", "P", "S", "Y", "Z", "A", "D", "?"],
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
                case "Z": {
                    // As Zulip's narrow_to_message_near: the selected
                    // message, in its conversation.
                    const message = selected_message();
                    if (message === undefined || message.is_local_echo) {
                        return false;
                    }
                    window.location.hash = message_hash(message, make_narrow_url_context(state));
                    return true;
                }
                case "A":
                    go_to({kind: "combined_feed"}, state);
                    return true;
                case "D":
                    window.location.hash = drafts_hash;
                    return true;
                default:
                    overlay.open("keyboard-shortcuts");
                    return true;
            }
        },
    });

    // The views, as Zulip's open_recent_view, open_inbox,
    // open_mentions_view, open_starred_message_view and
    // narrow_private. Ctrl+@ (Cmd+@ on a Mac) works while typing.
    use_hotkeys({
        keys: ["T", "Shift+I", "*", "Shift+P"],
        priority: hotkey_priority.app,
        run(key) {
            switch (key) {
                case "T":
                case "Shift+I": {
                    // In its own view, each goes to the view's search,
                    // as Recent's "Filter topics (t)" says.
                    const view = key === "T" ? "recent" : "inbox";
                    const search = document.querySelector<HTMLInputElement>(
                        ".app-main-column .view-search-input",
                    );
                    if (props.view === view && search !== null) {
                        search.focus();
                        return true;
                    }
                    window.location.hash = `#${view}`;
                    return true;
                }
                case "*":
                    go_to({kind: "starred"}, state);
                    return true;
                default:
                    go_to({kind: "filter", terms: [direct_messages_term]}, state);
                    return true;
            }
        },
    });
    // As Zulip's stream_cycle_backward and stream_cycle_forward,
    // outside a channel these do nothing.
    use_hotkeys({
        keys: ["Shift+A", "Shift+D"],
        priority: hotkey_priority.app,
        run(key) {
            const current_id = narrow_channel_id(props.narrow);
            const channel_id =
                current_id === undefined
                    ? undefined
                    : adjacent_channel_id(state, current_id, key === "Shift+D" ? 1 : -1);
            if (channel_id !== undefined) {
                go_to({kind: "channel", channel_id}, state);
            }
            return true;
        },
    });
    // Keys that Zulip replaced, which say what replaced them, as
    // Zulip's C_deprecated and toggle_stream_subscription. Shift+S
    // does so only with a message selected, since it subscribes in
    // the Channels overlay.
    use_hotkeys({
        keys: ["Shift+C", "Shift+S"],
        priority: hotkey_priority.app,
        run(key) {
            if (key === "Shift+S") {
                if (selected_message() === undefined) {
                    return false;
                }
                maybe_show_deprecation_notice("Shift + S");
                return true;
            }
            maybe_show_deprecation_notice("Shift + C");
            return true;
        },
    });
    use_hotkeys({
        keys: ["Ctrl+@", "Cmd+@"],
        priority: hotkey_priority.app,
        while_typing: true,
        run() {
            go_to({kind: "mentions"}, state);
            return true;
        },
    });

    // Esc, when nothing else took it: it leaves a text field, and
    // otherwise goes to the home view, unless the user turned that
    // off. Ctrl+[ goes there either way, as in Zulip. This client's
    // home view is the combined feed.
    use_hotkeys({
        keys: ["Escape"],
        priority: hotkey_priority.fallback,
        while_typing: true,
        run(key) {
            const focused = document.activeElement;
            if (is_typing_target(focused) && focused instanceof HTMLElement) {
                focused.blur();
                return true;
            }
            if (
                (key === "Escape" && !state.user_settings.web_escape_navigates_to_home_view) ||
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
            <InfoOverlayDialog overlay={overlay} />
            <DeprecationNoticeDialog />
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
