// What the UI asks the data layer to do. Requests follow the web
// app's message_fetch.ts, echo.ts, message_flags.ts and
// reactions.ts (Apache-2.0).

import {create_invite_link, send_invites} from "../api/invites.ts";
import {
    get_message_location,
    get_messages_summary,
    get_raw_message_content,
    get_raw_message_contents,
    get_read_receipts,
    render_message,
    send_submessage,
} from "../api/messages.ts";
import * as navigation_views_api from "../api/navigation_views.ts";
import {mark_onboarding_step_as_read} from "../api/onboarding_steps.ts";
import {create_reminder, delete_reminder} from "../api/reminders.ts";
import {upload_file} from "../api/resumable_upload.ts";
import * as saved_snippets_api from "../api/saved_snippets.ts";
import type {ScheduledMessageFields} from "../api/scheduled_messages.ts";
import {create_scheduled_message, delete_scheduled_message} from "../api/scheduled_messages.ts";
import {set_message_edit_typing_status, set_typing_status} from "../api/typing.ts";
import {get_thumbnail_status} from "../api/uploads.ts";
import {
    create_user_group,
    deactivate_user_group,
    update_user_group,
    update_user_group_membership,
} from "../api/user_groups.ts";
import {update_muted_user, update_status} from "../api/users.ts";

import type {ActionContext, DataActions} from "./action_types.ts";
import {create_channel_actions} from "./channel_actions.ts";
import {get_channel_info} from "./channel_info.ts";
import {create_echo} from "./echo_changes.ts";
import {create_message_edit} from "./message_edit.ts";
import {create_message_fetch} from "./message_fetch.ts";
import {create_message_flags} from "./message_flags.ts";
import {create_message_send} from "./message_send.ts";
import {create_message_store} from "./message_store.ts";
import {narrow_terms} from "./narrow_filter.ts";
import {create_people_actions} from "./people_actions.ts";
import {create_reactions} from "./reactions.ts";
import {create_recent_view_fetch} from "./recent_view_fetch.ts";
import {create_settings_actions} from "./settings_actions.ts";
import {create_topic_fetch} from "./topic_fetch.ts";
import type {AppState, MessageRecipient} from "./types.ts";
import {create_unread_ops} from "./unread_ops.ts";

function scheduled_message_to(to: MessageRecipient): ScheduledMessageFields["to"] {
    return to.kind === "channel"
        ? {type: "stream", stream_id: to.channel_id, topic: to.topic}
        : {type: "private", user_ids: to.user_ids};
}

export function create_actions(context: ActionContext): DataActions {
    const {account, state, update, signal} = context;
    const topics = create_topic_fetch(context);
    const message_store = create_message_store(context);
    const message_fetch = create_message_fetch(context, topics, message_store);
    const {refresh_narrow_in_background} = message_fetch;
    const unread_ops = create_unread_ops(context);
    const echo = create_echo(context, refresh_narrow_in_background);
    const {with_echo} = echo;

    const actions: DataActions = {
        ...create_people_actions(context),
        note_events: message_store.note_events,
        ...topics,
        ...message_fetch,
        ...create_recent_view_fetch(context, message_store),
        ...unread_ops,
        ...create_message_send(context),
        ...create_message_flags(context, echo, unread_ops),
        ...create_message_edit(context, echo, message_fetch),
        ...create_reactions(context),
        ...create_channel_actions(context, echo),
        ...create_settings_actions(context, echo),

        carry_over(new_state) {
            message_fetch.keep_shown_narrow(new_state);
            for (const message of Object.values(state.messages)) {
                if (message.is_local_echo) {
                    new_state.messages[message.id] = message;
                    new_state.local_echo_ids.push(message.id);
                }
            }
            unread_ops.keep_unsent_changes(new_state);
        },

        async schedule_message(to, content, scheduled_delivery_timestamp) {
            return create_scheduled_message(
                account,
                {to: scheduled_message_to(to), content, scheduled_delivery_timestamp},
                signal,
            );
        },

        async delete_scheduled_message(id) {
            await delete_scheduled_message(account, id, signal);
        },

        async create_reminder(message_id, scheduled_delivery_timestamp, note) {
            return create_reminder(
                account,
                {message_id, scheduled_delivery_timestamp, note},
                signal,
            );
        },

        async delete_reminder(id) {
            await delete_reminder(account, id, signal);
        },

        async set_user_muted(user_id, muted) {
            const apply =
                (is_muted: boolean) =>
                (draft: AppState): void => {
                    if (is_muted) {
                        draft.muted_user_ids[user_id] = true;
                    } else {
                        Reflect.deleteProperty(draft.muted_user_ids, user_id);
                    }
                };
            const was_muted = state.muted_user_ids[user_id] === true;
            await with_echo(apply(muted), apply(was_muted), async () =>
                update_muted_user(account, user_id, muted, signal),
            );
        },

        async create_saved_snippet(snippet) {
            await saved_snippets_api.create_saved_snippet(account, snippet, signal);
        },

        async edit_saved_snippet(saved_snippet_id, snippet) {
            await saved_snippets_api.edit_saved_snippet(account, saved_snippet_id, snippet, signal);
        },

        async delete_saved_snippet(saved_snippet_id) {
            await saved_snippets_api.delete_saved_snippet(account, saved_snippet_id, signal);
        },

        // A built-in view without a configuration is pinned, so
        // pinning one removes its configuration, and unpinning one
        // adds it.
        async set_navigation_view_pinned(fragment, is_pinned) {
            const view = state.navigation_views[fragment];
            if (view === undefined) {
                await navigation_views_api.add_navigation_view(
                    account,
                    {fragment, is_pinned},
                    signal,
                );
            } else if (is_pinned && (view.name ?? undefined) === undefined) {
                await navigation_views_api.remove_navigation_view(account, fragment, signal);
            } else {
                await navigation_views_api.update_navigation_view(
                    account,
                    fragment,
                    {is_pinned},
                    signal,
                );
            }
        },

        async create_user_group(group) {
            await create_user_group(account, group, signal);
        },

        async update_user_group(group_id, change) {
            await update_user_group(account, group_id, change, signal);
        },

        async update_user_group_membership(group_id, kind, change) {
            await update_user_group_membership(account, group_id, kind, change, signal);
        },

        async deactivate_user_group(group_id) {
            await deactivate_user_group(account, group_id, signal);
        },

        async send_invites(invitation) {
            await send_invites(account, invitation, signal);
        },

        async create_invite_link(invitation) {
            return await create_invite_link(account, invitation, signal);
        },

        async get_raw_content(message_id) {
            return get_raw_message_content(account, message_id, signal);
        },

        async get_message_location(message_id) {
            return get_message_location(account, message_id, signal);
        },

        async get_raw_contents(message_ids) {
            // The endpoint for one message also sends those from before
            // the user joined its channel.
            const [first_id, ...others] = message_ids;
            if (first_id !== undefined && others.length === 0) {
                return new Map([
                    [first_id, await get_raw_message_content(account, first_id, signal)],
                ]);
            }
            const channel_ids = new Set(
                message_ids.map((message_id) => {
                    const message = state.messages[message_id];
                    return message?.type === "stream" ? message.stream_id : undefined;
                }),
            );
            const [channel_id] = channel_ids;
            return get_raw_message_contents({
                account,
                message_ids,
                narrow:
                    channel_ids.size === 1 && channel_id !== undefined
                        ? [{operator: "channel", operand: channel_id}]
                        : [],
                signal,
            });
        },

        async get_read_receipts(message_id) {
            return get_read_receipts(account, message_id, signal);
        },

        // As the web app's post_onboarding_step_as_read. If this
        // fails, the notice shows again after a reload.
        async mark_one_time_notice_as_read(name, reminder_delay_seconds) {
            update((draft) => {
                Reflect.deleteProperty(draft.one_time_notices, name);
            });
            await mark_onboarding_step_as_read({
                account,
                onboarding_step: name,
                reminder_delay_seconds,
                signal,
            });
        },

        async render_message(content, {channel_id, populate_url_embed_data = false} = {}) {
            const language =
                channel_id === undefined
                    ? undefined
                    : get_channel_info(state, channel_id)?.default_code_block_language;
            return render_message(
                account,
                content,
                {
                    ...(populate_url_embed_data &&
                        state.realm.zulip_feature_level >= 513 && {populate_url_embed_data}),
                    // The server falls back to the organization's
                    // default.
                    ...(language !== undefined &&
                        language !== "" && {default_code_block_language: language}),
                },
                signal,
            );
        },

        async upload_file(file, options) {
            // Either signal stops the upload.
            const upload_signal =
                options.signal === undefined ? signal : AbortSignal.any([signal, options.signal]);
            return upload_file({
                account,
                file,
                signal: upload_signal,
                ...(options.on_progress !== undefined && {on_progress: options.on_progress}),
            });
        },

        set_typing_status(to, op) {
            void (async () => {
                try {
                    await set_typing_status(account, to, op, signal);
                } catch {
                    // As in Zulip, a lost notification is not worth
                    // an error.
                }
            })();
        },

        set_message_edit_typing_status(message_id, op) {
            void (async () => {
                try {
                    await set_message_edit_typing_status(
                        account,
                        {message_id, op, feature_level: state.realm.zulip_feature_level},
                        signal,
                    );
                } catch {
                    // As above.
                }
            })();
        },

        async update_user_status(status) {
            await update_status(account, status, signal);
        },

        async send_submessage(message_id, content) {
            await send_submessage({account, message_id, content, signal});
        },

        async get_topic_summary(channel_id, topic) {
            const terms = narrow_terms({kind: "topic", channel_id, topic}, state.current_user_id);
            return get_messages_summary(account, terms, signal);
        },

        async has_thumbnail(path_id) {
            return get_thumbnail_status(account, path_id, signal);
        },

        log_out() {
            context.on_log_out();
        },
        log_in() {
            context.on_log_in();
        },
    };
    return actions;
}
