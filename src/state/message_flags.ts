// Stars and collapses messages, and hides their link previews, as the
// web app's message_flags.ts, starred_messages_ui.ts and condense.ts
// (Apache-2.0).

import {get_messages, update_message_flags} from "../api/messages.ts";
import type {ServerEvent} from "../api/server_events.ts";

import type {ActionContext} from "./action_types.ts";
import type {Echo} from "./echo_changes.ts";
import {narrow_terms} from "./narrow_filter.ts";
import type {AppActions} from "./types.ts";
import type {UnreadOps} from "./unread_ops.ts";

export function create_message_flags(
    context: ActionContext,
    {echo_events}: Echo,
    {mark_as_read}: UnreadOps,
): Pick<
    AppActions,
    | "toggle_starred"
    | "toggle_hide_link_previews"
    | "set_collapsed"
    | "unstar_all_messages"
    | "unstar_all_messages_in_topic"
> {
    const {account, state, signal} = context;

    async function echo_message_flag(
        message_ids: number[],
        op: "add" | "remove",
        flag: "starred" | "collapsed" | "hide_link_previews",
    ): Promise<void> {
        const event_for = (event_op: "add" | "remove"): ServerEvent => ({
            id: -1,
            type: "update_message_flags",
            op: event_op,
            flag,
            messages: message_ids,
            all: false,
        });
        await echo_events([event_for(op)], [event_for(op === "add" ? "remove" : "add")], async () =>
            update_message_flags({account, message_ids, op, flag, signal}),
        );
    }

    return {
        // As Zulip's starred_messages_ui, the star changes before the
        // server's event confirms it. A failed request puts it back.
        async toggle_starred(message_id) {
            const message = state.messages[message_id];
            if (message === undefined || message.is_local_echo) {
                return;
            }
            const starring = echo_message_flag(
                [message_id],
                message.is_starred ? "remove" : "add",
                "starred",
            );
            // As the web app, starring a message is reading it, so
            // that every starred message is read.
            void mark_as_read([message_id]);
            await starring;
        },

        // As the web app's toggle_hide_link_previews, the previews
        // change before the server's event confirms it. A failed
        // request puts them back.
        async toggle_hide_link_previews(message_id) {
            const message = state.messages[message_id];
            if (message === undefined || message.is_local_echo) {
                return;
            }
            await echo_message_flag(
                [message_id],
                message.hide_link_previews ? "remove" : "add",
                "hide_link_previews",
            );
        },

        // As Zulip's condense.collapse and uncollapse, the message
        // changes before the server's event confirms it. A failed
        // request puts it back.
        async set_collapsed(message_id, collapsed) {
            const message = state.messages[message_id];
            if (
                message === undefined ||
                message.is_local_echo ||
                message.is_collapsed === collapsed
            ) {
                return;
            }
            await echo_message_flag([message_id], collapsed ? "add" : "remove", "collapsed");
        },

        // As the web app's message_flags.unstar_all_messages_in_topic,
        // which leaves any starred messages past the newest 1000 for
        // another try rather than add an endpoint for this.
        async unstar_all_messages_in_topic(channel_id, topic) {
            const response = await get_messages({
                account,
                narrow: [
                    ...narrow_terms({kind: "topic", channel_id, topic}, state.current_user_id),
                    {operator: "is", operand: "starred"},
                ],
                anchor: "newest",
                num_before: 1000,
                num_after: 0,
                signal,
            });
            const message_ids = response.messages.map((message) => message.id);
            if (message_ids.length === 0) {
                return;
            }
            await update_message_flags({
                account,
                message_ids,
                op: "remove",
                flag: "starred",
                signal,
            });
        },

        // As the web app's message_flags.unstar_all_messages, but at
        // once, as toggle_starred.
        async unstar_all_messages() {
            const message_ids = Object.keys(state.starred_message_ids).map(Number);
            if (message_ids.length > 0) {
                await echo_message_flag(message_ids, "remove", "starred");
            }
        },
    };
}
