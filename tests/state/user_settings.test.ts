import {expect, it} from "vitest";

import {
    channel_default_view_code,
    convert_desktop_icon_count_display,
    convert_mark_read_on_scroll_policy,
    convert_stream_unreads_count_display_policy,
    stream_unreads_count_display_policy_code,
} from "../../src/state/user_settings.ts";

it("reads the settings that the API sends as numbers", () => {
    expect([1, 2, 3, 4].map((value) => convert_mark_read_on_scroll_policy(value))).toEqual([
        "always",
        "conversation_only",
        "never",
        // A newer server's.
        undefined,
    ]);
    expect([1, 2, 3, 4].map((value) => convert_stream_unreads_count_display_policy(value))).toEqual(
        ["all_channels", "unmuted_channels", "no_channels", undefined],
    );
    expect([1, 2, 3, 4, 5].map((value) => convert_desktop_icon_count_display(value))).toEqual([
        "all_messages",
        "dm_mention_followed_topic",
        "dm_mention",
        "none",
        undefined,
    ]);
});

it("writes the numbers that the API takes", () => {
    expect(stream_unreads_count_display_policy_code("all_channels")).toBe(1);
    expect(stream_unreads_count_display_policy_code("unmuted_channels")).toBe(2);
    expect(stream_unreads_count_display_policy_code("no_channels")).toBe(3);
    expect(channel_default_view_code("top_topic")).toBe(1);
    expect(channel_default_view_code("channel_feed")).toBe(2);
    expect(channel_default_view_code("list_of_topics")).toBe(3);
    expect(channel_default_view_code("top_unread_topic")).toBe(4);
});
