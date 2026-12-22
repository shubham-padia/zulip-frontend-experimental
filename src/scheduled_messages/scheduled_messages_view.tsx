// The scheduled messages view, #scheduled, as zulip/zulip's
// scheduled_messages_overlay_ui.ts and scheduled_message.hbs
// (Apache-2.0): the messages that the server is to send later, the
// next one first, each under its own recipient header.

import "./scheduled_messages.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, onSettled} from "solid-js";

import {report_failure} from "../hotkeys/report_failure.ts";
import {$t, $t_parts, intl} from "../i18n.ts";
import {
    CalendarIcon,
    ChannelIcon,
    ChevronRightIcon,
    CircleAlertIcon,
    DirectMessageIcon,
    HashtagIcon,
    TrashIcon,
} from "../icons.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel, subscription_color} from "../state/channel_info.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {ScheduledMessage} from "../state/types.ts";
import {topic_display_name} from "../topics.ts";
import {is_click_in_message, scroll_to_rest_of_card} from "../views/card_list.ts";
import {use_card_view_hotkeys} from "../views/card_view_hotkeys.ts";
import {EmptyState} from "../views/empty_state.tsx";
import {
    focus_first_row,
    focus_row,
    grid_key_of,
    handle_view_keydown,
    navigable_rows,
} from "../views/grid_navigation.ts";

import {scheduled_message_editing} from "./scheduled_message_editing.ts";
import {
    format_send_at_time,
    scheduled_message_narrow,
    sorted_scheduled_messages,
} from "./scheduled_messages_data.ts";

function ChannelRecipient(props: {stream_id: number; topic: string}): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() => find_channel(state, props.stream_id));
    return (
        <>
            <span class="scheduled-message-channel">
                <Show
                    when={channel()}
                    fallback={<HashtagIcon class="scheduled-message-recipient-icon" />}
                >
                    {(found) => (
                        <ChannelIcon class="scheduled-message-recipient-icon" channel={found()} />
                    )}
                </Show>
                <span class="scheduled-message-channel-name">
                    {channel()?.name ?? $t({defaultMessage: "Unknown channel"})}
                </span>
            </span>
            <ChevronRightIcon class="scheduled-message-chevron" />
            <span
                class={[
                    "scheduled-message-topic",
                    {"scheduled-message-topic-empty": props.topic === ""},
                ]}
            >
                {topic_display_name(props.topic, state.realm)}
            </span>
        </>
    );
}

function DirectMessageRecipient(props: {user_ids: number[]}): JSX.Element {
    const {state} = use_app();
    const label = (): string => {
        if (is_conversation_with_self(props.user_ids, state)) {
            return $t({defaultMessage: "You"});
        }
        const recipients = intl.formatList(get_recipient_names(props.user_ids, state), {
            style: "long",
            type: "unit",
        });
        return $t({defaultMessage: "You and {recipients}"}, {recipients});
    };
    return (
        <span class="scheduled-message-dm">
            <DirectMessageIcon class="scheduled-message-recipient-icon" />
            <span class="scheduled-message-dm-label">{label()}</span>
        </span>
    );
}

function ScheduledMessageCard(props: {
    scheduled_message: ScheduledMessage;
    on_edit: () => void;
    on_delete: () => void;
}): JSX.Element {
    const {state} = use_app();
    const channel_color = (): string | undefined =>
        props.scheduled_message.type === "stream"
            ? subscription_color(state, props.scheduled_message.stream_id)
            : undefined;
    return (
        <article
            class={[
                "scheduled-message",
                {"scheduled-message-to-channel": props.scheduled_message.type === "stream"},
            ]}
            style={{"--color-scheduled-message-channel": channel_color()}}
            data-scheduled-message-id={props.scheduled_message.scheduled_message_id}
            data-nav-row=""
            onKeyDown={(event) => {
                if (
                    (event.key === "Delete" || event.key === "Backspace") &&
                    !event.altKey &&
                    !event.ctrlKey &&
                    !event.metaKey
                ) {
                    event.preventDefault();
                    props.on_delete();
                }
            }}
        >
            <div class="scheduled-message-header">
                <span class="scheduled-message-recipient">
                    <Switch>
                        <Match
                            when={
                                props.scheduled_message.type === "stream"
                                    ? props.scheduled_message
                                    : undefined
                            }
                        >
                            {(message) => (
                                <ChannelRecipient
                                    stream_id={message().stream_id}
                                    topic={message().topic}
                                />
                            )}
                        </Match>
                        <Match
                            when={
                                props.scheduled_message.type === "private"
                                    ? props.scheduled_message
                                    : undefined
                            }
                        >
                            {(message) => <DirectMessageRecipient user_ids={message().user_ids} />}
                        </Match>
                    </Switch>
                </span>
                <Show when={props.scheduled_message.failed}>
                    <span
                        class="scheduled-message-failed"
                        role="img"
                        data-tooltip={$t({
                            defaultMessage: "This message could not be sent at the scheduled time.",
                        })}
                        aria-label={$t({
                            defaultMessage: "This message could not be sent at the scheduled time.",
                        })}
                    >
                        <CircleAlertIcon class="scheduled-message-failed-icon" />
                    </span>
                </Show>
                <time
                    class="scheduled-message-time"
                    datetime={new Date(
                        props.scheduled_message.scheduled_delivery_timestamp * 1000,
                    ).toISOString()}
                >
                    {format_send_at_time(
                        props.scheduled_message.scheduled_delivery_timestamp,
                        state.user_settings.twenty_four_hour_time,
                    )}
                </time>
                <button
                    type="button"
                    class="scheduled-message-delete"
                    data-nav-col="delete"
                    aria-label={$t({defaultMessage: "Delete"})}
                    data-tooltip={$t({defaultMessage: "Delete scheduled message"})}
                    data-tooltip-hotkey="Backspace"
                    onClick={() => {
                        props.on_delete();
                    }}
                >
                    <TrashIcon class="app-icon" />
                </button>
            </div>
            {/* As the web app's overlay, a click or Enter edits the
                message; its links still open. */}
            <div
                class="scheduled-message-body"
                role="button"
                tabindex={0}
                data-nav-col="edit"
                data-nav-default=""
                aria-label={$t({defaultMessage: "Edit scheduled message"})}
                onClick={(event) => {
                    if (!is_click_in_message(event)) {
                        props.on_edit();
                    }
                }}
                onKeyDown={(event) => {
                    if (event.key === "Enter" && event.target === event.currentTarget) {
                        event.preventDefault();
                        props.on_edit();
                    }
                }}
            >
                <RenderedContent
                    class="scheduled-message-content"
                    message={{
                        content: props.scheduled_message.rendered_content,
                        is_stream_wildcard_mentioned: false,
                        is_topic_wildcard_mentioned: false,
                    }}
                />
            </div>
        </article>
    );
}

export function ScheduledMessagesView(): JSX.Element {
    const {state, actions} = use_app();
    const scheduled_messages = createMemo(() => sorted_scheduled_messages(state));
    let view: HTMLDivElement | undefined;

    function delete_scheduled_message(scheduled_message: ScheduledMessage): void {
        // The focus moves on to the next message, or back to the one
        // before when it was the last, as in the web app's overlay.
        const row = view?.querySelector<HTMLElement>(
            `[data-scheduled-message-id="${CSS.escape(String(scheduled_message.scheduled_message_id))}"]`,
        );
        if (row?.contains(document.activeElement) === true) {
            const rows = view === undefined ? [] : navigable_rows(view);
            const index = rows.indexOf(row);
            const next = rows[index + 1] ?? rows[index - 1];
            if (next !== undefined) {
                focus_row(next);
            }
        }
        void report_failure(
            state,
            actions.delete_scheduled_message(scheduled_message.scheduled_message_id),
        );
    }

    // As the web app's edit_scheduled_message, the message opens in
    // the compose box of its conversation.
    function edit_scheduled_message(scheduled_message: ScheduledMessage): void {
        scheduled_message_editing(state).request_edit(scheduled_message.scheduled_message_id);
        window.location.hash = narrow_to_hash(
            scheduled_message_narrow(scheduled_message),
            make_narrow_url_context(state),
        );
    }

    use_card_view_hotkeys();

    // As in Inbox, an arrow key with nothing focused goes to the
    // first message.
    onSettled(() => {
        // As Zulip, the first message has focus, for the keyboard.
        if (view !== undefined) {
            focus_first_row(view);
        }
        const on_document_keydown = (event: KeyboardEvent): void => {
            const key = grid_key_of(event);
            if (
                view !== undefined &&
                event.target === document.body &&
                (key === "down" || key === "up")
            ) {
                event.preventDefault();
                focus_first_row(view);
            }
        };
        document.addEventListener("keydown", on_document_keydown);
        return () => {
            document.removeEventListener("keydown", on_document_keydown);
        };
    });

    return (
        <div
            ref={(element) => {
                view = element;
            }}
            class="view-page scheduled-messages-view"
            onKeyDown={(event) => {
                if (view === undefined) {
                    return;
                }
                const row = event.target.closest<HTMLElement>("[data-nav-row]");
                if (row !== null && scroll_to_rest_of_card(row, grid_key_of(event))) {
                    event.preventDefault();
                    return;
                }
                handle_view_keydown(event, view);
            }}
        >
            <div class="view-page-content">
                <Show when={scheduled_messages().length > 0}>
                    <p class="scheduled-messages-hint">
                        <For
                            each={$t_parts<JSX.Element>(
                                {
                                    defaultMessage:
                                        "To edit or reschedule a message, click on it or press <z-shortcut></z-shortcut>.",
                                },
                                {
                                    "z-shortcut": () => (
                                        <kbd class="scheduled-messages-shortcut">Enter</kbd>
                                    ),
                                },
                            )}
                        >
                            {(part) => part}
                        </For>
                    </p>
                </Show>
                <Show
                    when={scheduled_messages().length > 0}
                    fallback={
                        <EmptyState
                            icon={<CalendarIcon class="app-icon" />}
                            title={$t({defaultMessage: "No scheduled messages."})}
                        />
                    }
                >
                    <div class="scheduled-messages-list">
                        <For each={scheduled_messages()}>
                            {(scheduled_message) => (
                                <ScheduledMessageCard
                                    scheduled_message={scheduled_message}
                                    on_edit={() => {
                                        edit_scheduled_message(scheduled_message);
                                    }}
                                    on_delete={() => {
                                        delete_scheduled_message(scheduled_message);
                                    }}
                                />
                            )}
                        </For>
                    </div>
                </Show>
            </div>
        </div>
    );
}
