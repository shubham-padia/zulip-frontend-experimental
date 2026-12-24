// The values that the sections of a channel's permissions show, saved or
// not, for the settings that depend on them.

import * as z from "zod/mini";

import {group_setting_value_schema} from "../api/register.ts";
import type {PendingChanges} from "../settings/pending_changes.tsx";
import type {AppState, ChannelInfo} from "../state/types.ts";

import type {ChannelPrivacy} from "./channel_permissions.ts";
import {
    channel_create_topic_feature_level,
    channel_privacy,
    everyone_can_create_topics,
} from "./channel_settings_data.ts";

const privacy_schema = z.enum(["public", "private", "web_public"]);

export function shown_privacy(channel: ChannelInfo, pending: PendingChanges): ChannelPrivacy {
    return pending.value("privacy", () => channel_privacy(channel), privacy_schema);
}

// Whether subscribers can view messages sent before they joined.
export function shown_history(channel: ChannelInfo, pending: PendingChanges): boolean {
    return (
        shown_privacy(channel, pending) !== "private" ||
        pending.value(
            "history_public_to_subscribers",
            () => channel.history_public_to_subscribers,
            z.boolean(),
        )
    );
}

// As the web app, these follow both the saved value and an unsaved one.
export function is_history_protected(channel: ChannelInfo, pending: PendingChanges): boolean {
    return !channel.history_public_to_subscribers || !shown_history(channel, pending);
}

export function are_topics_restricted(
    state: AppState,
    channel: ChannelInfo,
    pending: PendingChanges,
): boolean {
    return (
        state.realm.zulip_feature_level >= channel_create_topic_feature_level &&
        !(
            everyone_can_create_topics(state, channel.can_create_topic_group) &&
            everyone_can_create_topics(
                state,
                pending.value(
                    "can_create_topic_group",
                    () => channel.can_create_topic_group,
                    group_setting_value_schema,
                ),
            )
        )
    );
}
