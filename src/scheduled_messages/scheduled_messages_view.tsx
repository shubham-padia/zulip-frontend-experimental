// The scheduled messages view, #scheduled, as zulip/zulip's
// scheduled_messages_overlay_ui.ts and scheduled_message.hbs
// (Apache-2.0): the messages that the server is to send later, the
// next one first, each under its own recipient header.

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, snapshot} from "solid-js";

import {report_failure} from "../hotkeys/report_failure.ts";
import {$t, intl} from "../i18n.ts";
import {CalendarIcon, ChannelIcon, ChevronRightIcon, navigation_icons} from "../icons.tsx";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import {open_narrow} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel, subscription_color} from "../state/channel_info.ts";
import type {ScheduledMessage} from "../state/types.ts";
import {topic_display_name} from "../topics.ts";
import {is_click_in_message} from "../views/card_list.ts";
import {CardListHint} from "../views/card_list_hint.tsx";

import {scheduled_message_editing} from "./scheduled_message_editing.ts";
import {scheduled_message_narrow, sorted_scheduled_messages} from "./scheduled_messages_data.ts";
import {SendLaterCard, SendLaterView} from "./send_later.tsx";

function ChannelRecipient(props: {stream_id: number; topic: string}): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() => find_channel(state, props.stream_id));
    return (
        <>
            <span class="scheduled-message-channel">
                <Show
                    when={channel()}
                    fallback={<navigation_icons.channel class="scheduled-message-recipient-icon" />}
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
            <navigation_icons.direct_message class="scheduled-message-recipient-icon" />
            <span class="scheduled-message-dm-label">{label()}</span>
        </span>
    );
}

function Recipient(props: {scheduled_message: ScheduledMessage}): JSX.Element {
    return (
        <Switch>
            <Match
                when={
                    props.scheduled_message.type === "stream" ? props.scheduled_message : undefined
                }
            >
                {(message) => (
                    <ChannelRecipient stream_id={message().stream_id} topic={message().topic} />
                )}
            </Match>
            <Match
                when={
                    props.scheduled_message.type === "private" ? props.scheduled_message : undefined
                }
            >
                {(message) => <DirectMessageRecipient user_ids={message().user_ids} />}
            </Match>
        </Switch>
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
        <SendLaterCard
            class={{"scheduled-message-to-channel": props.scheduled_message.type === "stream"}}
            style={{"--color-scheduled-message-channel": channel_color()}}
            data-scheduled-message-id={props.scheduled_message.scheduled_message_id}
            recipient={<Recipient scheduled_message={props.scheduled_message} />}
            failure={
                props.scheduled_message.failed
                    ? $t({
                          defaultMessage: "This message could not be sent at the scheduled time.",
                      })
                    : undefined
            }
            scheduled_delivery_timestamp={props.scheduled_message.scheduled_delivery_timestamp}
            rendered_content={props.scheduled_message.rendered_content}
            // As the web app's overlay, a click or Enter edits the
            // message; its links still open.
            body={{
                role: "button",
                "data-nav-col": "edit",
                "aria-label": $t({defaultMessage: "Edit scheduled message"}),
                onClick(event) {
                    if (!is_click_in_message(event)) {
                        props.on_edit();
                    }
                },
                onKeyDown(event) {
                    if (event.key === "Enter" && event.target === event.currentTarget) {
                        event.preventDefault();
                        props.on_edit();
                    }
                },
            }}
            delete_label={$t({defaultMessage: "Delete scheduled message"})}
            on_delete={() => {
                props.on_delete();
            }}
        />
    );
}

export function ScheduledMessagesView(): JSX.Element {
    const {state, actions} = use_app();
    const scheduled_messages = createMemo(() => sorted_scheduled_messages(state));

    // As the web app's edit_scheduled_message, the message is no
    // longer scheduled, and opens in the compose box of its
    // conversation.
    async function edit_scheduled_message(scheduled_message: ScheduledMessage): Promise<void> {
        const message = snapshot(scheduled_message);
        await actions.delete_scheduled_message(message.scheduled_message_id);
        scheduled_message_editing(state).request_edit(message);
        open_narrow(state, scheduled_message_narrow(message));
    }

    return (
        <SendLaterView
            class="scheduled-messages-view"
            is_empty={scheduled_messages().length === 0}
            empty_icon={<CalendarIcon class="app-icon" />}
            empty_title={$t({defaultMessage: "No scheduled messages."})}
            hint={
                <CardListHint
                    text={{
                        defaultMessage:
                            "To edit or reschedule a message, click on it or press <z-shortcut></z-shortcut>.",
                    }}
                />
            }
        >
            <For each={scheduled_messages()}>
                {(scheduled_message) => (
                    <ScheduledMessageCard
                        scheduled_message={scheduled_message}
                        on_edit={() => {
                            void report_failure(state, edit_scheduled_message(scheduled_message));
                        }}
                        on_delete={() => {
                            void report_failure(
                                state,
                                actions.delete_scheduled_message(
                                    scheduled_message.scheduled_message_id,
                                ),
                            );
                        }}
                    />
                )}
            </For>
        </SendLaterView>
    );
}
