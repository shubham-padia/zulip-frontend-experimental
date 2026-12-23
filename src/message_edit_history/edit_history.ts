// Which messages show as edited or moved, who may see their history,
// and the versions the history overlay shows, as zulip/zulip's
// web/src/message_edit_history.ts and message_list_tooltips.ts
// (Apache-2.0).

import type {MessageHistoryEntry} from "../api/messages.ts";
import {$t} from "../i18n.ts";
import {format_message_time, format_recipient_date} from "../message_feed/time_format.ts";
import {find_channel} from "../state/channel_info.ts";
import type {AppState, Message} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {is_widget_edited} from "../widgets/widget_data.ts";

// A change to a poll counts as an edit, but has no time or history.
export function is_edited(message: Message): boolean {
    return message.last_edit_timestamp !== undefined || is_widget_edited(message);
}

export function is_moved(message: Message): boolean {
    return message.last_moved_timestamp !== undefined;
}

// What history of the message the user may open: all of it, only
// its moves, or none, by the organization's
// message_edit_history_visibility_policy.
export function edit_history_access(
    state: Pick<AppState, "realm">,
    message: Message,
): "all" | "moves" | undefined {
    if (message.is_local_echo) {
        return undefined;
    }
    const policy = state.realm.realm_message_edit_history_visibility_policy;
    if (policy === "all" && (message.last_edit_timestamp !== undefined || is_moved(message))) {
        return "all";
    }
    if (policy === "moves" && is_moved(message)) {
        return "moves";
    }
    return undefined;
}

// The label of what opens the history, as in the web app's
// message_edit_notice_tooltip.hbs.
export function view_history_label(state: Pick<AppState, "realm">, message: Message): string {
    if (edit_history_access(state, message) === "all" && is_edited(message)) {
        return is_moved(message)
            ? $t({defaultMessage: "View edit and move history"})
            : $t({defaultMessage: "View edit history"});
    }
    return $t({defaultMessage: "View move history"});
}

// The overlay's title, as message_history_overlay.hbs.
export function edit_history_title(state: Pick<AppState, "realm">, message: Message): string {
    if (edit_history_access(state, message) === "all" && is_edited(message)) {
        return is_moved(message)
            ? $t({defaultMessage: "Message edit and move history"})
            : $t({defaultMessage: "Message edit history"});
    }
    return $t({defaultMessage: "Message move history"});
}

// As message_list_tooltips' get_time_string: "today at 3:04 PM", or
// "Jul 27 at 3:04 PM".
export function edit_time_string(
    timestamp: number,
    now: Date,
    twenty_four_hour_time: boolean,
    capitalize = false,
): string {
    let date = format_recipient_date(timestamp, now, false).text;
    // Only "Today" and "Yesterday" have no digits.
    if (!capitalize && !/\d/.test(date)) {
        date = date.toLowerCase();
    }
    return $t(
        {defaultMessage: "{date} at {time}"},
        {date, time: format_message_time(timestamp, twenty_four_hour_time)},
    );
}

// The lines of the edited notice's tooltip.
export function edit_notice_tooltip(
    state: Pick<AppState, "realm" | "user_settings">,
    message: Message,
    now: Date,
): string[] {
    const twenty_four_hour_time = state.user_settings.twenty_four_hour_time;
    const lines: string[] = [];
    if (edit_history_access(state, message) !== undefined) {
        lines.push(view_history_label(state, message));
    }
    if (message.last_edit_timestamp !== undefined) {
        lines.push(
            $t(
                {defaultMessage: "Last edited {edited_time_string}."},
                {
                    edited_time_string: edit_time_string(
                        message.last_edit_timestamp,
                        now,
                        twenty_four_hour_time,
                    ),
                },
            ),
        );
    } else if (is_widget_edited(message)) {
        lines.push($t({defaultMessage: "This poll has been edited."}));
    }
    if (message.last_moved_timestamp !== undefined) {
        lines.push(
            $t(
                {defaultMessage: "Last moved {moved_time_string}."},
                {
                    moved_time_string: edit_time_string(
                        message.last_moved_timestamp,
                        now,
                        twenty_four_hour_time,
                    ),
                },
            ),
        );
    }
    return lines;
}

export type TopicName = {
    name: string;
    // The empty topic, shown by the realm's name for it.
    is_empty: boolean;
};

// One version of the message, as the overlay shows it.
export type EditHistoryVersion = {
    timestamp: number;
    // Such as "Edited by Iago".
    notice: string;
    // The channel the message was in after this version, for the
    // header's color; undefined for a direct message.
    stream_id: number | undefined;
    // The message's content, or a diff with the previous version.
    content_html: string | undefined;
    // A move to another channel, or, for the first version when the
    // user sees only moves, where the message was first sent.
    channel: {name: string; prev_name: string | undefined} | undefined;
    topic: {name: TopicName; prev_name: TopicName | undefined} | undefined;
};

function channel_name(
    state: Pick<AppState, "channels" | "unsubscribed_channels" | "archived_channels">,
    id: number,
): string {
    return find_channel(state, id)?.name ?? $t({defaultMessage: "Unknown channel"});
}

function topic_name(state: Pick<AppState, "realm">, topic: string): TopicName {
    return topic === ""
        ? {name: get_final_topic_display_name("", state.realm), is_empty: true}
        : {name: topic, is_empty: false};
}

// An image that was deleted before the server made its thumbnail is
// still loading in the history, and always will be.
function without_loading_images(html: string | undefined): string | undefined {
    if (html === undefined) {
        return undefined;
    }
    const template = document.createElement("template");
    template.innerHTML = html;
    const images = template.content.querySelectorAll("img.image-loading-placeholder");
    if (images.length === 0) {
        return html;
    }
    for (const image of images) {
        image.setAttribute("src", "/static/images/errors/image-not-exist.png");
        image.setAttribute(
            "alt",
            $t({defaultMessage: "This file does not exist or has been deleted."}),
        );
        image.classList.remove("image-loading-placeholder");
    }
    return template.innerHTML;
}

// As the web app's fetch_and_render_message_history: the versions
// of the message, oldest first, from its history.
export function edit_history_versions(
    history: MessageHistoryEntry[],
    message: Message,
    state: Pick<
        AppState,
        "realm" | "users" | "channels" | "unsubscribed_channels" | "archived_channels"
    >,
): EditHistoryVersion[] {
    const moves_only = state.realm.realm_message_edit_history_visibility_policy === "moves";
    // As the web app, versions without a user, from before March
    // 2017, are left out.
    const entries = history.filter(
        (entry): entry is MessageHistoryEntry & {user_id: number} => entry.user_id !== null,
    );

    // The channel after each version: the message's channel now,
    // back to before each move.
    let stream_id = message.type === "stream" ? message.stream_id : undefined;
    const stream_ids: (number | undefined)[] = [];
    for (const entry of entries.toReversed()) {
        stream_ids.unshift(stream_id);
        if (entry.prev_stream !== undefined) {
            stream_id = entry.prev_stream;
        }
    }
    const original_stream_id = stream_id;

    return entries.map((entry, index) => {
        const full_name =
            state.users[entry.user_id]?.full_name ?? $t({defaultMessage: "Unknown user"});
        const after_stream_id = stream_ids[index];
        const version: EditHistoryVersion = {
            timestamp: entry.timestamp,
            notice: "",
            stream_id: after_stream_id,
            content_html: undefined,
            channel: undefined,
            topic: undefined,
        };
        if (index === 0) {
            version.notice = $t({defaultMessage: "Posted by {full_name}"}, {full_name});
            if (!moves_only) {
                version.content_html = without_loading_images(entry.rendered_content);
            } else if (original_stream_id !== undefined) {
                version.channel = {
                    name: channel_name(state, original_stream_id),
                    prev_name: undefined,
                };
                version.topic = {name: topic_name(state, entry.topic), prev_name: undefined};
            }
            return version;
        }
        const content_edited = entry.prev_content !== undefined;
        version.notice = content_edited
            ? $t({defaultMessage: "Edited by {full_name}"}, {full_name})
            : $t({defaultMessage: "Moved by {full_name}"}, {full_name});
        if (content_edited) {
            version.content_html = without_loading_images(entry.content_html_diff);
        }
        if (entry.prev_stream !== undefined && after_stream_id !== undefined) {
            version.channel = {
                name: channel_name(state, after_stream_id),
                prev_name: channel_name(state, entry.prev_stream),
            };
        }
        if (entry.prev_topic !== undefined) {
            version.topic = {
                name: topic_name(state, entry.topic),
                prev_name: topic_name(state, entry.prev_topic),
            };
        }
        return version;
    });
}
