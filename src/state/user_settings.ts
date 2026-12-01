// The user settings that the API sends as numbers, as in zulip/zulip's
// web/src/settings_config.ts (Apache-2.0).

import type {
    ChannelDefaultView,
    DesktopIconCountDisplay,
    MarkReadOnScrollPolicy,
    StreamUnreadsCountDisplayPolicy,
} from "./types.ts";

const mark_read_on_scroll_policies = new Map<number, MarkReadOnScrollPolicy>([
    [1, "always"],
    [2, "conversation_only"],
    [3, "never"],
]);

const stream_unreads_count_display_policies = new Map<number, StreamUnreadsCountDisplayPolicy>([
    [1, "all_channels"],
    [2, "unmuted_channels"],
    [3, "no_channels"],
]);

const channel_default_views = new Map<number, ChannelDefaultView>([
    [1, "top_topic"],
    [2, "channel_feed"],
    [3, "list_of_topics"],
    [4, "top_unread_topic"],
]);

const desktop_icon_count_displays = new Map<number, DesktopIconCountDisplay>([
    [1, "all_messages"],
    [2, "dm_mention_followed_topic"],
    [3, "dm_mention"],
    [4, "none"],
]);

// Each returns undefined for a number a newer server may add.
export function convert_mark_read_on_scroll_policy(
    value: number,
): MarkReadOnScrollPolicy | undefined {
    return mark_read_on_scroll_policies.get(value);
}

export function convert_stream_unreads_count_display_policy(
    value: number,
): StreamUnreadsCountDisplayPolicy | undefined {
    return stream_unreads_count_display_policies.get(value);
}

export function convert_desktop_icon_count_display(
    value: number,
): DesktopIconCountDisplay | undefined {
    return desktop_icon_count_displays.get(value);
}

export function convert_channel_default_view(value: number): ChannelDefaultView | undefined {
    return channel_default_views.get(value);
}

// The codes that PATCH /settings takes.
export function stream_unreads_count_display_policy_code(
    policy: StreamUnreadsCountDisplayPolicy,
): number {
    return code_of(stream_unreads_count_display_policies, policy);
}

export function channel_default_view_code(view: ChannelDefaultView): number {
    return code_of(channel_default_views, view);
}

function code_of<T>(values: Map<number, T>, value: T): number {
    for (const [code, each] of values) {
        if (each === value) {
            return code;
        }
    }
    throw new Error("Unknown setting value");
}
