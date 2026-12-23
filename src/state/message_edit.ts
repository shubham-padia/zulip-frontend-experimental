// Edits, moves and deletes messages, as the web app's message_edit.ts
// and message_delete.ts (Apache-2.0).

import {delete_topic} from "../api/channels.ts";
import type {DetachedUpload} from "../api/messages.ts";
import {delete_message, get_message_history, update_message} from "../api/messages.ts";
import {get_loaded_server_emoji_data} from "../emoji/use_emoji_data.ts";
import {render_local_echo} from "../markdown/local_echo.ts";
import {toggled_resolved_name} from "../resolved_topic.ts";
import {sha256_hash} from "../util.ts";

import type {ActionContext} from "./action_types.ts";
import type {DeleteEcho} from "./delete_echo.ts";
import {echo_delete} from "./delete_echo.ts";
import type {Echo} from "./echo_changes.ts";
import type {MessageFetch} from "./message_fetch.ts";
import type {TopicPlace} from "./message_moves.ts";
import {notify_messages_moved} from "./message_moves.ts";
import {can_rename_topics_of_any_age} from "./message_permissions.ts";
import {echo_edit, end_pending_edit} from "./messages.ts";
import {echo_move, whole_topic_move} from "./move_echo.ts";
import type {AppActions, AppState} from "./types.ts";

// How often to repeat a request to delete a topic that timed out
// before it was done, as the web app's message_delete.delete_topic.
const delete_topic_max_attempts = 10;

export function create_message_edit(
    context: ActionContext,
    {with_echo}: Echo,
    {find_dm_conversation}: MessageFetch,
): Pick<
    AppActions,
    | "edit_message"
    | "move_messages"
    | "toggle_topic_resolved"
    | "delete_message"
    | "delete_topic"
    | "get_message_history"
> {
    const {account, state, update, signal} = context;

    // Shows a move of a whole topic before the server's events
    // confirm it, with the views that follow it, and undoes it if the
    // request fails.
    async function echo_topic_move(
        from: TopicPlace,
        to: TopicPlace,
        request: () => Promise<void>,
        on_echo?: () => void,
    ): Promise<void> {
        const move = whole_topic_move(state, from, to);
        if (move === undefined) {
            await request();
            return;
        }
        let undo_move: ((draft: AppState) => void) | undefined;
        // Views that follow the messages read where they were.
        notify_messages_moved([move]);
        await with_echo(
            (draft) => {
                undo_move = echo_move(draft, move);
                on_echo?.();
            },
            (draft) => {
                notify_messages_moved([{...move, from: to, to: from}]);
                undo_move?.(draft);
            },
            request,
        );
    }

    return {
        async edit_message(message_id, content, options) {
            // As the web app's save_message_row_edit, show the edit
            // at once where the client renders it as the server would.
            const echo = render_local_echo(
                content,
                state,
                get_loaded_server_emoji_data(state.realm.server_emoji_data_url),
            );
            if (echo !== undefined) {
                update((draft) => {
                    echo_edit(draft, message_id, echo);
                });
                options?.on_echo?.();
            }
            let detached_uploads: DetachedUpload[];
            try {
                const prev_content = options?.prev_content;
                detached_uploads = await update_message({
                    account,
                    message_id,
                    content,
                    prev_content_sha256:
                        prev_content === undefined ? undefined : await sha256_hash(prev_content),
                    signal,
                });
            } catch (error) {
                update((draft) => {
                    end_pending_edit(draft, message_id, {restore: true});
                });
                throw error;
            }
            update((draft) => {
                end_pending_edit(draft, message_id, {restore: false});
            });
            return detached_uploads;
        },

        async move_messages(message_id, move, options = {}) {
            const message = state.messages[message_id];
            const moves_channel =
                move.stream_id !== undefined &&
                message?.type === "stream" &&
                move.stream_id !== message.stream_id;
            const request = async (): Promise<void> => {
                await update_message({
                    account,
                    message_id,
                    topic: move.topic,
                    // The server takes a channel only when it changes.
                    stream_id: moves_channel ? move.stream_id : undefined,
                    propagate_mode: move.propagate_mode,
                    send_notification_to_old_thread: move.send_notification_to_old_thread,
                    send_notification_to_new_thread: move.send_notification_to_new_thread,
                    signal,
                });
            };
            // Where the messages may be too old to move, the server
            // may offer to move only some.
            if (
                options.on_echo !== undefined &&
                message?.type === "stream" &&
                !moves_channel &&
                move.propagate_mode === "change_all" &&
                can_rename_topics_of_any_age(state)
            ) {
                const {stream_id, topic} = message;
                await echo_topic_move(
                    {stream_id, topic},
                    {stream_id, topic: move.topic},
                    request,
                    options.on_echo,
                );
                return;
            }
            await request();
        },

        async get_message_history(message_id) {
            return get_message_history({
                account,
                message_id,
                allow_empty_topic_name: state.realm.zulip_feature_level >= 334,
                signal,
            });
        },

        async delete_message(message_id) {
            let echo: DeleteEcho | undefined;
            await with_echo(
                (draft) => {
                    echo = echo_delete(draft, message_id);
                },
                (draft) => {
                    echo?.undo(draft);
                },
                async () => delete_message(account, message_id, signal),
            );
            if (echo?.emptied_dm_conversation !== undefined) {
                try {
                    await find_dm_conversation(echo.emptied_dm_conversation);
                } catch {
                    // The message is deleted, which is what counts.
                }
            }
        },

        // As the web app's message_edit.toggle_resolve_topic: the
        // notice goes to the topic under its new name only.
        async toggle_topic_resolved(message_id, topic) {
            const new_topic = toggled_resolved_name(topic);
            const request = async (): Promise<void> => {
                await update_message({
                    account,
                    message_id,
                    topic: new_topic,
                    propagate_mode: "change_all",
                    send_notification_to_old_thread: false,
                    send_notification_to_new_thread: true,
                    signal,
                });
            };
            const message = state.messages[message_id];
            if (message?.type !== "stream") {
                await request();
                return;
            }
            const {stream_id} = message;
            await echo_topic_move({stream_id, topic}, {stream_id, topic: new_topic}, request);
        },

        async delete_topic(channel_id, topic) {
            for (let attempt = 1; ; attempt += 1) {
                const response = await delete_topic(account, channel_id, topic, signal);
                if (response.complete || attempt >= delete_topic_max_attempts) {
                    return;
                }
            }
        },
    };
}
