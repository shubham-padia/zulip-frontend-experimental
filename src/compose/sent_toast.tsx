// The toast for a sent message that the user can't see where they are,
// in place of a banner, as in the Frosted look.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createEffect, createSignal, untrack} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {feed_end} from "../message_feed/feed_end.ts";
import {message_hash} from "../message_link.ts";
import type {Narrow} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import {use_app} from "../state/app_context.ts";
import {can_apply_locally} from "../state/narrow_filter.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, Message} from "../state/types.ts";
import {topic_display_name} from "../topics.ts";

import "./compose_banners.css";
import {is_outside_narrow} from "./compose_notifications.ts";

// How long the toast for a sent message that is not on screen stays,
// as Frosted's toast with an action.
const sent_toast_duration_ms = 5000;

// The message is outside the view, or in it below the screen.
type SentToast = {id: number; message: Message; place: "outside" | "below"};

export type SentToastControl = {
    // Points to a sent message, unless it is on screen.
    show_if_out_of_view: (message_id: number) => void;
    clear: () => void;
    view: () => JSX.Element;
};

export function create_sent_toast(options: {
    // Undefined in a view that is not a narrow, such as Inbox.
    narrow: () => Narrow | undefined;
    channel_name: (channel_id: number) => string;
}): SentToastControl {
    const {state, actions} = use_app();
    const [sent_toast, set_sent_toast] = createSignal<SentToast | undefined>(undefined);
    let toast_count = 0;
    const end = feed_end(state);

    // Scrolled to, the message needs no more pointing at.
    createEffect(
        () => sent_toast()?.place === "below" && !end.is_above_end(),
        (is_seen) => {
            if (is_seen) {
                set_sent_toast(undefined);
            }
        },
    );

    function show_sent_toast(message: Message, place: SentToast["place"]): void {
        toast_count += 1;
        set_sent_toast({id: toast_count, message, place});
    }

    // Points to a sent message that the user can't see where they are.
    function note_sent_message(message_id: number, narrow: Narrow | undefined): void {
        const message = state.messages[message_id];
        if (message === undefined) {
            return;
        }
        // A view that is not a narrow shows no messages.
        if (narrow === undefined || is_outside_narrow(message, narrow, state)) {
            show_sent_toast(message, "outside");
        } else if (untrack(end.is_above_end)) {
            show_sent_toast(message, "below");
        }
    }

    // Only the server knows if a message belongs in a search, as in
    // the web app's notify_messages_outside_current_search.
    async function note_sent_from_search(message_id: number, narrow: Narrow): Promise<void> {
        const key = narrow_key(narrow);
        let matches: ReadonlySet<number> | undefined;
        try {
            matches = await actions.check_narrow_matches(key, [message_id]);
        } catch {
            // The message was sent, and only this notice is lost.
            return;
        }
        const current = untrack(options.narrow);
        if (matches === undefined || current === undefined || narrow_key(current) !== key) {
            return;
        }
        const message = state.messages[message_id];
        if (message !== undefined && !matches.has(message_id)) {
            show_sent_toast(message, "outside");
        } else {
            note_sent_message(message_id, narrow);
        }
    }

    function clear(): void {
        set_sent_toast(undefined);
    }

    return {
        show_if_out_of_view(message_id) {
            const narrow = options.narrow();
            if (narrow !== undefined && !can_apply_locally(narrow)) {
                void note_sent_from_search(message_id, narrow);
                return;
            }
            note_sent_message(message_id, narrow);
        },
        clear,
        view: () => (
            <SentToastView
                toast={sent_toast()}
                channel_name={options.channel_name}
                on_scroll_down={end.scroll_to_end}
                on_done={clear}
            />
        ),
    };
}

function sent_toast_label(
    message: Message,
    channel_name: (channel_id: number) => string,
    state: AppState,
): string {
    if (message.type === "stream") {
        return $t(
            {defaultMessage: "Message sent to #{channel_name} › {topic_name}"},
            {
                channel_name: channel_name(message.stream_id),
                topic_name: topic_display_name(message.topic, state.realm),
            },
        );
    }
    if (is_conversation_with_self(message.recipient_ids, state)) {
        return $t({defaultMessage: "Message sent to yourself"});
    }
    return $t(
        {defaultMessage: "Message sent to {recipient_names}"},
        {
            recipient_names: intl.formatList(get_recipient_names(message.recipient_ids, state)),
        },
    );
}

// The Frosted toast for a sent message that is not on screen, with a
// link to its conversation if it is outside the view, or a button that
// scrolls to it if it is further down. It stays while the pointer or focus is on it.
function SentToastView(props: {
    toast: SentToast | undefined;
    channel_name: (channel_id: number) => string;
    on_scroll_down: () => void;
    on_done: () => void;
}): JSX.Element {
    const {state} = use_app();
    const [held, set_held] = createSignal(false);
    function finish(): void {
        set_held(false);
        props.on_done();
    }
    createEffect(
        () => [props.toast, held()] as const,
        ([toast, is_held]) => {
            if (toast === undefined || is_held) {
                return undefined;
            }
            const timer = setTimeout(() => {
                props.on_done();
            }, sent_toast_duration_ms);
            return () => {
                clearTimeout(timer);
            };
        },
    );
    return (
        <Portal>
            <div class="compose-sent-toast-region" role="status" aria-live="polite">
                <Show when={props.toast} keyed>
                    {(toast) => (
                        <div
                            class="compose-sent-toast"
                            onPointerEnter={() => {
                                set_held(true);
                            }}
                            onPointerLeave={() => {
                                set_held(false);
                            }}
                            onFocusIn={() => {
                                set_held(true);
                            }}
                            onFocusOut={() => {
                                set_held(false);
                            }}
                        >
                            <Show
                                when={toast.place === "outside"}
                                fallback={
                                    <>
                                        <span class="compose-sent-toast-text">
                                            {$t({
                                                defaultMessage:
                                                    "Sent! Scroll down to view your message.",
                                            })}
                                        </span>
                                        <button
                                            type="button"
                                            class="compose-sent-toast-action"
                                            onClick={() => {
                                                finish();
                                                props.on_scroll_down();
                                            }}
                                        >
                                            {$t({defaultMessage: "Scroll down"})}
                                        </button>
                                    </>
                                }
                            >
                                <span class="compose-sent-toast-text">
                                    {sent_toast_label(toast.message, props.channel_name, state)}
                                </span>
                                <a
                                    class="compose-sent-toast-action"
                                    href={message_hash(
                                        toast.message,
                                        make_narrow_url_context(state),
                                    )}
                                    onClick={finish}
                                >
                                    {$t({defaultMessage: "Go to conversation"})}
                                </a>
                            </Show>
                        </div>
                    )}
                </Show>
            </div>
        </Portal>
    );
}
