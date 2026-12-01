// The user settings that the API sends as numbers, as in zulip/zulip's
// web/src/settings_config.ts (Apache-2.0).

import type {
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
