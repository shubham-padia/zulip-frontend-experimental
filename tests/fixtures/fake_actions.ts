import type {AppActions} from "../../src/state/types.ts";

// Actions that record their calls and do nothing else.
export function make_fake_actions(): AppActions & {
    calls: unknown[][];
    // Typing notifications, apart from the other calls, since every
    // keystroke may make one.
    typing_calls: unknown[][];
    // The user ids of presence fetches, apart from the other calls,
    // since every user card of a user without presence makes one.
    presence_calls: number[];
} {
    const calls: unknown[][] = [];
    const typing_calls: unknown[][] = [];
    const presence_calls: number[] = [];
    const record =
        (name: string) =>
        async (...args: unknown[]): Promise<void> => {
            calls.push([name, ...args]);
            await Promise.resolve();
        };
    return {
        calls,
        typing_calls,
        presence_calls,
        load_narrow: record("load_narrow"),
        load_older: record("load_older"),
        load_recent_view_history: record("load_recent_view_history"),
        load_more_recent_view_history: record("load_more_recent_view_history"),
        load_newer: record("load_newer"),
        load_narrow_edge: record("load_narrow_edge"),
        find_dm_conversation: record("find_dm_conversation"),
        async check_narrow_matches(key, message_ids) {
            await Promise.resolve();
            calls.push(["check_narrow_matches", key, message_ids]);
            return new Set(message_ids);
        },
        // Finds no message; tests replace it to find one.
        async find_message_id(narrow: unknown, place: unknown) {
            calls.push(["find_message_id", narrow, place]);
            await Promise.resolve();
            return undefined;
        },
        load_messages: record("load_messages"),
        load_narrow_updates: record("load_narrow_updates"),
        // Records the message, not the options.
        async send_message(to: unknown, content: string) {
            calls.push(["send_message", to, content]);
            await Promise.resolve();
        },
        async schedule_message(to: unknown, content: string, timestamp: number) {
            calls.push(["schedule_message", to, content, timestamp]);
            await Promise.resolve();
            return 70;
        },
        reschedule_message: record("reschedule_message"),
        delete_scheduled_message: record("delete_scheduled_message"),
        async create_reminder(message_id: number, timestamp: number, note: string) {
            calls.push(["create_reminder", message_id, timestamp, note]);
            await Promise.resolve();
            return 17;
        },
        delete_reminder: record("delete_reminder"),
        async was_message_sent() {
            await Promise.resolve();
            return false;
        },
        add_failed_message(to: unknown, content: string, draft_id: string) {
            calls.push(["add_failed_message", to, content, draft_id]);
        },
        dismiss_failed_message(message_id: number) {
            calls.push(["dismiss_failed_message", message_id]);
        },
        load_channel_topics(channel_id: number) {
            calls.push(["load_channel_topics", channel_id]);
        },
        refresh_topics: record("refresh_topics"),
        fetch_channel_topics: record("fetch_channel_topics"),
        mark_as_read: record("mark_as_read"),
        mark_narrow_as_read: record("mark_narrow_as_read"),
        mark_narrow_as_unread: record("mark_narrow_as_unread"),
        set_topic_visibility_policy: record("set_topic_visibility_policy"),
        set_subscription_property: record("set_subscription_property"),
        set_subscription_properties: record("set_subscription_properties"),
        set_user_muted: record("set_user_muted"),
        create_saved_snippet: record("create_saved_snippet"),
        edit_saved_snippet: record("edit_saved_snippet"),
        delete_saved_snippet: record("delete_saved_snippet"),
        set_navigation_view_pinned: record("set_navigation_view_pinned"),
        load_channel_subscribers: record("load_channel_subscribers"),
        subscribe_to_channel: record("subscribe_to_channel"),
        subscribe_users_to_channel: record("subscribe_users_to_channel"),
        unsubscribe_from_channel: record("unsubscribe_from_channel"),
        load_user_subscriptions: record("load_user_subscriptions"),
        subscribe_user: record("subscribe_user"),
        unsubscribe_user: record("unsubscribe_user"),
        set_user_group_member: record("set_user_group_member"),
        update_user: record("update_user"),
        reactivate_user: record("reactivate_user"),
        async load_user_presence(user_id: number) {
            presence_calls.push(user_id);
            await Promise.resolve();
        },
        load_all_presences: record("load_all_presences"),
        create_channel: record("create_channel"),
        create_user_group: record("create_user_group"),
        update_user_group: record("update_user_group"),
        update_user_group_membership: record("update_user_group_membership"),
        deactivate_user_group: record("deactivate_user_group"),
        send_invites: record("send_invites"),
        async create_invite_link(invitation: unknown) {
            calls.push(["create_invite_link", invitation]);
            await Promise.resolve();
            return "http://localhost:9991/join/abcdefghijklmnopqrstuvwx/";
        },
        toggle_reaction: record("toggle_reaction"),
        send_submessage: record("send_submessage"),
        toggle_starred: record("toggle_starred"),
        toggle_hide_link_previews: record("toggle_hide_link_previews"),
        set_collapsed: record("set_collapsed"),
        async get_raw_content(message_id: number) {
            calls.push(["get_raw_content", message_id]);
            await Promise.resolve();
            return `Raw content of ${message_id}`;
        },
        async get_message_location(message_id: number) {
            calls.push(["get_message_location", message_id]);
            await Promise.resolve();
            throw new Error("No such message");
        },
        async get_raw_contents(message_ids: readonly number[]) {
            calls.push(["get_raw_contents", message_ids]);
            await Promise.resolve();
            return new Map(message_ids.map((id) => [id, `Raw content of ${id}`]));
        },
        async get_read_receipts(message_id: number) {
            calls.push(["get_read_receipts", message_id]);
            await Promise.resolve();
            return [];
        },
        async edit_message(...args) {
            calls.push(["edit_message", ...args]);
            await Promise.resolve();
            return [];
        },
        move_messages: record("move_messages"),
        async get_message_history(message_id: number) {
            calls.push(["get_message_history", message_id]);
            await Promise.resolve();
            return [];
        },
        delete_message: record("delete_message"),
        async get_topic_message_id(channel_id: number, topic: string) {
            calls.push(["get_topic_message_id", channel_id, topic]);
            await Promise.resolve();
            return 1;
        },
        async get_topic_placement(channel_id: number, topic: string, message_id: number) {
            calls.push(["get_topic_placement", channel_id, topic, message_id]);
            await Promise.resolve();
            return {is_oldest: false, is_newest: false};
        },
        async fetch_channel_topic_names(channel_id: number) {
            calls.push(["fetch_channel_topic_names", channel_id]);
            await Promise.resolve();
            return ["lunch", "dinner"];
        },
        mark_one_time_notice_as_read: record("mark_one_time_notice_as_read"),
        toggle_resolve_topic: record("toggle_resolve_topic"),
        delete_topic: record("delete_topic"),
        unstar_all_messages_in_topic: record("unstar_all_messages_in_topic"),
        mark_as_unread_from: record("mark_as_unread_from"),
        undo_mark_as_read: record("undo_mark_as_read"),
        change_settings: record("change_settings"),
        mark_all_as_read: record("mark_all_as_read"),
        unstar_all_messages: record("unstar_all_messages"),
        update_user_status: record("update_user_status"),
        set_typing_status(to: unknown, op: string) {
            typing_calls.push([to, op]);
        },
        set_message_edit_typing_status(message_id: number, op: string) {
            typing_calls.push([{message_id}, op]);
        },
        async upload_file(file: File) {
            calls.push(["upload_file", file.name]);
            await Promise.resolve();
            return {url: `/user_uploads/2/ab/${file.name}`, filename: file.name};
        },
        async render_message(content: string) {
            calls.push(["render_message", content]);
            await Promise.resolve();
            return `<p>${content}</p>`;
        },
        async get_topic_summary(channel_id: number, topic: string) {
            calls.push(["get_topic_summary", channel_id, topic]);
            await Promise.resolve();
            return "<p>They chose tacos.</p>";
        },
        async has_thumbnail(path_id: string) {
            calls.push(["has_thumbnail", path_id]);
            await Promise.resolve();
            return true;
        },
        log_out() {
            calls.push(["log_out"]);
        },
        set_spectator_setting(name, value) {
            calls.push(["set_spectator_setting", name, value]);
        },
        log_in() {
            calls.push(["log_in"]);
        },
    };
}
