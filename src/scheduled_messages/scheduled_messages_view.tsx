// The scheduled messages view, #scheduled, as zulip/zulip's
// scheduled_messages_overlay_ui.ts and scheduled_message.hbs
// (Apache-2.0): the messages that the server is to send later, the
// next one first, each under its own recipient header.

import type {JSX} from "@solidjs/web";
import {For, Match, Switch, createMemo, snapshot} from "solid-js";

import {create_today} from "../clock.ts";
import {compose_drafts} from "../compose/compose_drafts.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {navigation_icons} from "../icons.tsx";
import {unsent_dm_label} from "../people.ts";
import {open_narrow} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {can_post_messages_in_channel} from "../state/message_permissions.ts";
import type {ScheduledMessage} from "../state/types.ts";
import {TopicLabel} from "../topic_label.tsx";
import {CardListHint} from "../views/card_list_hint.tsx";
import {UnsentChannelHeader, UnsentDirectMessageHeader} from "../views/unsent_message.tsx";

import {scheduled_message_editing} from "./scheduled_message_editing.ts";
import {scheduled_message_narrow, sorted_scheduled_messages} from "./scheduled_messages_data.ts";
import {SendLaterCard, SendLaterView} from "./send_later.tsx";

function ScheduledMessageHeader(props: {
    scheduled_message: ScheduledMessage;
    date: JSX.Element;
}): JSX.Element {
    const {state} = use_app();
    return (
        <Switch>
            <Match
                when={
                    props.scheduled_message.type === "stream" ? props.scheduled_message : undefined
                }
            >
                {(message) => (
                    <UnsentChannelHeader
                        channel_id={message().stream_id}
                        unknown_channel={$t({defaultMessage: "Unknown channel"})}
                        topic={<TopicLabel topic={message().topic} />}
                        is_empty_topic={message().topic === ""}
                        date={props.date}
                    />
                )}
            </Match>
            <Match
                when={
                    props.scheduled_message.type === "private" ? props.scheduled_message : undefined
                }
            >
                {(message) => (
                    <UnsentDirectMessageHeader
                        user_ids={message().user_ids}
                        label={unsent_dm_label(message().user_ids, state)}
                        date={props.date}
                    />
                )}
            </Match>
        </Switch>
    );
}

function ScheduledMessageCard(props: {
    today: Date;
    scheduled_message: ScheduledMessage;
    on_edit: () => Promise<boolean>;
    on_delete: () => Promise<boolean>;
}): JSX.Element {
    const {state} = use_app();
    return (
        <SendLaterCard
            data-scheduled-message-id={props.scheduled_message.scheduled_message_id}
            sender_id={state.current_user_id}
            today={props.today}
            header={(date) => (
                <ScheduledMessageHeader scheduled_message={props.scheduled_message} date={date} />
            )}
            failure={
                props.scheduled_message.failed
                    ? $t({
                          defaultMessage: "This message could not be sent at the scheduled time.",
                      })
                    : undefined
            }
            scheduled_delivery_timestamp={props.scheduled_message.scheduled_delivery_timestamp}
            rendered_content={props.scheduled_message.rendered_content}
            on_open={async () => props.on_edit()}
            // As the web app's overlay, Enter edits the message too; its
            // links still open.
            body={{
                role: "button",
                "data-nav-col": "edit",
                "aria-label": $t({defaultMessage: "Edit scheduled message"}),
            }}
            delete_label={$t({defaultMessage: "Delete scheduled message"})}
            on_delete={async () => props.on_delete()}
        />
    );
}

export function ScheduledMessagesView(): JSX.Element {
    const {state, actions} = use_app();
    const today = create_today();
    const scheduled_messages = createMemo(() => sorted_scheduled_messages(state));

    function can_post(channel_id: number): boolean {
        const channel = get_channel_info(state, channel_id);
        return channel !== undefined && can_post_messages_in_channel(state, channel);
    }

    // As the web app's edit_scheduled_message, the message is no
    // longer scheduled, and opens in the compose box of its
    // conversation. Where the user may not post, such as in an
    // archived channel, that box stays closed, so the message goes to
    // the drafts instead.
    async function edit_scheduled_message(scheduled_message: ScheduledMessage): Promise<void> {
        const message = snapshot(scheduled_message);
        await actions.delete_scheduled_message(message.scheduled_message_id);
        if (message.type === "stream" && !can_post(message.stream_id)) {
            compose_drafts(state).add({
                kind: "channel",
                channel_id: message.stream_id,
                topic: message.topic,
                content: message.content,
                updated_at: Date.now(),
                is_sending_saving: false,
            });
            window.location.hash = "#drafts";
            hotkey_feedback(state).show({
                text: $t({defaultMessage: "You do not have permission to post in this channel."}),
            });
            return;
        }
        scheduled_message_editing(state).request_edit(message);
        open_narrow(state, scheduled_message_narrow(message));
    }

    return (
        <SendLaterView
            class="scheduled-messages-view"
            is_empty={scheduled_messages().length === 0}
            icon={navigation_icons.scheduled}
            empty_title={$t({defaultMessage: "No scheduled messages."})}
            help_path="/help/schedule-a-message"
            hint={
                <CardListHint
                    text={{
                        defaultMessage:
                            "To edit or reschedule a message, click on it or press <z-shortcut></z-shortcut>.",
                    }}
                    touch_text={$t({
                        defaultMessage: "Tap a message to edit or reschedule it.",
                    })}
                />
            }
        >
            <For each={scheduled_messages()}>
                {(scheduled_message) => (
                    <ScheduledMessageCard
                        scheduled_message={scheduled_message}
                        today={today()}
                        on_edit={async () =>
                            report_failure(state, edit_scheduled_message(scheduled_message))
                        }
                        on_delete={async () =>
                            report_failure(
                                state,
                                actions.delete_scheduled_message(
                                    scheduled_message.scheduled_message_id,
                                ),
                            )
                        }
                    />
                )}
            </For>
        </SendLaterView>
    );
}
