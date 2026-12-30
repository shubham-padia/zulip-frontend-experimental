// Sends and schedules messages. A sent message shows before the server
// has it, as the web app's echo.ts and transmit.ts (Apache-2.0).

import {flush} from "solid-js";

import {get_raw_message_contents_after, send_message} from "../api/messages.ts";
import type {ScheduledMessageFields} from "../api/scheduled_messages.ts";
import {
    create_scheduled_message,
    delete_scheduled_message,
    reschedule_message,
} from "../api/scheduled_messages.ts";
import {get_loaded_server_emoji_data} from "../emoji/use_emoji_data.ts";
import {get_topic_links} from "../markdown/linkifiers.ts";
import type {LocalEcho} from "../markdown/local_echo.ts";
import {plain_text_local_echo, render_local_echo} from "../markdown/local_echo.ts";
import type {Narrow} from "../narrow_url.ts";
import {sorted_ids} from "../util.ts";

import type {ActionContext, DataActions} from "./action_types.ts";
import {add_local_echo, remove_local_echo} from "./local_echoes.ts";
import {add_to_narrows} from "./messages.ts";
import {narrow_terms} from "./narrow_filter.ts";
import type {AppActions, AppState, Message, MessageRecipient, SentMessage} from "./types.ts";
import {convert_visibility_policy} from "./user_topics.ts";

// As the web app's wait for the event of a sent message.
const SENT_EVENT_TIMEOUT_MS = 5000;

// The message to look for is among the user's first ones after it was
// sent.
const SENT_MESSAGES_TO_CHECK = 100;
const SENT_CHECK_TIMEOUT_MS = 5000;

type PendingSend = {
    transmit: () => Promise<SentMessage>;
    make_echo: (id: number, is_local_echo: boolean) => Message;
    in_flight: boolean;
    // The message's id, once its event has come.
    delivered_id: number | undefined;
    on_failed: (() => void) | undefined;
    on_delivered_late: (() => void) | undefined;
    on_sent: ((sent: SentMessage) => void) | undefined;
};

function api_recipient(to: MessageRecipient): ScheduledMessageFields["to"] {
    return to.kind === "channel"
        ? {type: "stream", stream_id: to.channel_id, topic: to.topic}
        : {type: "private", user_ids: to.user_ids};
}

// A message of the current user, as it shows before the server's event
// brings it. A fresh one each call, so the store never shares one
// object, or its reactions, between two ids.
function make_sent_message({
    state,
    to,
    rendered,
    id,
    is_local_echo,
    draft_id,
}: {
    state: AppState;
    to: MessageRecipient;
    rendered: LocalEcho;
    id: number;
    is_local_echo: boolean;
    draft_id?: string | undefined;
}): Message {
    const sender = state.users[state.current_user_id];
    const base = {
        id,
        sender_id: state.current_user_id,
        sender_full_name: sender?.full_name ?? "",
        sender_email: sender?.email ?? "",
        avatar_url: sender?.avatar_url ?? null,
        timestamp: Math.floor(Date.now() / 1000),
        ...rendered,
        reactions: [],
        submessages: [],
        is_read: true,
        is_starred: false,
        hide_link_previews: false,
        // Our own message, which never notifies.
        is_mentioned_directly: false,
        has_alert_word: false,
        is_collapsed: false,
        is_local_echo,
        draft_id,
        last_edit_timestamp: undefined,
        last_moved_timestamp: undefined,
        is_historical: to.kind === "channel" && state.channels[to.channel_id] === undefined,
    };
    return to.kind === "channel"
        ? {
              ...base,
              type: "stream",
              stream_id: to.channel_id,
              topic: to.topic,
              topic_links: get_topic_links(to.topic, state.realm_linkifiers),
          }
        : {
              ...base,
              type: "private",
              recipient_ids: sorted_ids([...to.user_ids, state.current_user_id]),
          };
}

export function create_message_send(
    context: ActionContext,
): Pick<
    AppActions,
    | "send_message"
    | "was_message_sent"
    | "add_failed_message"
    | "dismiss_failed_message"
    | "schedule_message"
    | "reschedule_message"
    | "delete_scheduled_message"
> &
    Pick<DataActions, "note_delivered"> {
    const {account, state, update, signal} = context;

    // Messages being sent, or whose send failed, by local id. One that is
    // no longer shown stays, as its event may come yet.
    const pending_sends = new Map<number, PendingSend>();

    // As the web app's transmit.send_message: when the server has a
    // sent message but its event does not come, the connection for
    // events has probably died unnoticed.
    const awaiting_events = new Set<number>();
    function expect_event(local_id: number): void {
        awaiting_events.add(local_id);
        setTimeout(() => {
            if (awaiting_events.delete(local_id) && !signal.aborted) {
                context.restart_events();
            }
        }, SENT_EVENT_TIMEOUT_MS);
    }

    // Sends a local echo's message. As Zulip's echo.ts, a failed send
    // leaves the echo in place, marked failed.
    async function transmit(local_id: number, pending: PendingSend): Promise<void> {
        let sent: SentMessage;
        pending.in_flight = true;
        try {
            sent = await pending.transmit();
        } catch (error) {
            if (pending.delivered_id === undefined) {
                pending.on_failed?.();
                update((draft) => {
                    const failed = draft.messages[local_id];
                    if (failed?.is_local_echo === true) {
                        failed.failed_request = true;
                        // A narrow fetched meanwhile leaves out an
                        // echo that the server may have had.
                        add_to_narrows(draft, failed);
                    }
                });
                throw error;
            }
            // Only the server's answer was lost.
            sent = {
                message_id: pending.delivered_id,
                automatic_new_visibility_policy: undefined,
            };
        } finally {
            pending.in_flight = false;
        }

        // Unless the message event came first, show the echo under
        // its server id until the event brings the rendered message.
        update((draft) => {
            const local_echo = draft.messages[local_id];
            if (local_echo?.is_local_echo !== true) {
                return;
            }
            remove_local_echo(draft, local_id);
            if (draft.messages[sent.message_id] === undefined) {
                const confirmed = pending.make_echo(sent.message_id, false);
                draft.messages[sent.message_id] = confirmed;
                add_to_narrows(draft, confirmed);
            }
        });
        if (pending.delivered_id === undefined) {
            expect_event(local_id);
        }
        // on_sent looks the message up, and a store shows what was
        // written to it only once flushed.
        flush();
        pending.on_sent?.(sent);
    }

    // As the web app's echo.reify_message_id: the event of a sent
    // message shows that the server has it, even where the request
    // failed because its answer was lost.
    function note_delivered(local_id: number, message_id: number): void {
        awaiting_events.delete(local_id);
        const pending = pending_sends.get(local_id);
        if (pending === undefined) {
            return;
        }
        pending.delivered_id = message_id;
        if (!pending.in_flight) {
            pending_sends.delete(local_id);
            pending.on_delivered_late?.();
        }
    }

    // A local id just above every known message id, as in the web
    // app's local_message.ts. The store may not show the last one yet.
    let last_local_id = 0;
    function next_local_id(): number {
        const known_ids = Object.keys(state.messages).map(Number);
        const latest = Math.max(context.max_message_id(), last_local_id, ...known_ids);
        const next = Number.parseFloat((latest + 0.01).toFixed(3));
        // The server's ids are whole numbers.
        last_local_id = Number.isSafeInteger(next) ? next + 0.01 : next;
        return last_local_id;
    }

    // As the web app, render the Markdown when the client can match the
    // server. Where only the server can, the web app shows no echo, but
    // this client keeps a failed send in the feed to send again, so it
    // shows the plain text.
    function render(content: string): LocalEcho {
        return (
            render_local_echo(
                content,
                state,
                get_loaded_server_emoji_data(state.realm.server_emoji_data_url),
            ) ?? plain_text_local_echo(content)
        );
    }

    return {
        note_delivered,

        async send_message(to, content, options) {
            const local_id = next_local_id();
            options?.on_start?.(Math.floor(local_id));
            const rendered = render(content);
            const make_echo = (id: number, is_local_echo: boolean): Message =>
                make_sent_message({
                    state,
                    to,
                    rendered,
                    id,
                    is_local_echo,
                    draft_id: is_local_echo ? options?.draft_id : undefined,
                });
            const echo = make_echo(local_id, true);
            update((draft) => {
                add_local_echo(draft, echo);
            });
            const pending: PendingSend = {
                async transmit() {
                    const response = await send_message({
                        account,
                        to: api_recipient(to),
                        content,
                        echo: {queue_id: context.queue_id(), local_id: String(local_id)},
                        signal,
                    });
                    return {
                        message_id: response.id,
                        automatic_new_visibility_policy:
                            response.automatic_new_visibility_policy === undefined
                                ? undefined
                                : convert_visibility_policy(
                                      response.automatic_new_visibility_policy,
                                  ),
                    };
                },
                make_echo,
                in_flight: false,
                delivered_id: undefined,
                on_failed: options?.on_failed,
                on_delivered_late: options?.on_delivered_late,
                on_sent: options?.on_sent,
            };
            pending_sends.set(local_id, pending);
            await transmit(local_id, pending);
            pending_sends.delete(local_id);
        },

        async was_message_sent(to, content, after_message_id) {
            const narrow: Narrow = to.kind === "channel" ? {...to, kind: "topic"} : to;
            const contents = await get_raw_message_contents_after({
                account,
                narrow: [
                    ...narrow_terms(narrow, state.current_user_id),
                    {operator: "sender", operand: state.current_user_id, negated: false},
                ],
                message_id: after_message_id,
                count: SENT_MESSAGES_TO_CHECK,
                signal: AbortSignal.any([signal, AbortSignal.timeout(SENT_CHECK_TIMEOUT_MS)]),
            });
            return contents.includes(content);
        },

        add_failed_message(to, content, draft_id) {
            const echo = make_sent_message({
                state,
                to,
                rendered: render(content),
                id: next_local_id(),
                is_local_echo: true,
                draft_id,
            });
            update((draft) => {
                add_local_echo(draft, {...echo, failed_request: true});
            });
        },

        async schedule_message(to, content, scheduled_delivery_timestamp) {
            return create_scheduled_message(
                account,
                {to: api_recipient(to), content, scheduled_delivery_timestamp},
                signal,
            );
        },

        async reschedule_message(id, scheduled_delivery_timestamp) {
            await reschedule_message(account, id, scheduled_delivery_timestamp, signal);
        },

        async delete_scheduled_message(id) {
            await delete_scheduled_message(account, id, signal);
        },

        dismiss_failed_message(message_id) {
            if (state.messages[message_id]?.failed_request !== true) {
                return;
            }
            update((draft) => {
                remove_local_echo(draft, message_id);
            });
        },
    };
}
