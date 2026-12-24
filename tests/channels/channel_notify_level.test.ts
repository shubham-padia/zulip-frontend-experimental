import {expect, it} from "vitest";

import {
    channel_notify_level,
    notify_level_changes,
} from "../../src/channels/channel_notify_level.ts";
import type {AppState, Channel} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";

function make_state(channel: Partial<Channel> = {}): AppState {
    return make_app_state({
        channels: {9: make_channel({stream_id: 9, ...channel})},
        settings_data: {realm_push_notifications_enabled: true},
    });
}

it("tells what a channel notifies of", () => {
    const state = make_state();
    const channel = state.channels[9]!;
    // As the user's settings for all channels.
    state.user_settings.enable_stream_email_notifications = true;
    expect(channel_notify_level(state, channel)).toBe("every_message");
    channel.email_notifications = false;
    expect(channel_notify_level(state, channel)).toBe("mentions");
    channel.push_notifications = true;
    expect(channel_notify_level(state, channel)).toBe("every_message");
    // A server without them sends none.
    state.settings_data["realm_push_notifications_enabled"] = false;
    expect(channel_notify_level(state, channel)).toBe("mentions");
    channel.is_muted = true;
    expect(channel_notify_level(state, channel)).toBe("muted");
});

it("keeps the ways to be notified while a channel is muted", () => {
    const state = make_state({desktop_notifications: true, email_notifications: true});
    const channel = state.channels[9]!;
    expect(notify_level_changes(state, channel, "muted")).toEqual([
        {property: "is_muted", value: true},
    ]);
    channel.is_muted = true;
    expect(notify_level_changes(state, channel, "every_message")).toEqual([
        {property: "is_muted", value: false},
    ]);
    expect(notify_level_changes(state, channel, "mentions")).toEqual([
        {property: "is_muted", value: false},
        {property: "desktop_notifications", value: false},
        {property: "email_notifications", value: false},
    ]);
});

it("notifies of every message as the user has it for all channels, or on devices", () => {
    const off = {
        desktop_notifications: false,
        audible_notifications: false,
        push_notifications: false,
        email_notifications: false,
    };
    const state = make_state(off);
    const channel = state.channels[9]!;
    state.user_settings.enable_stream_email_notifications = true;
    expect(notify_level_changes(state, channel, "every_message")).toEqual([
        {property: "is_muted", value: false},
        {property: "email_notifications", value: true},
    ]);
    state.user_settings.enable_stream_email_notifications = false;
    expect(notify_level_changes(state, channel, "every_message")).toEqual([
        {property: "is_muted", value: false},
        {property: "desktop_notifications", value: true},
        {property: "audible_notifications", value: true},
        {property: "push_notifications", value: true},
    ]);
    state.settings_data["realm_push_notifications_enabled"] = false;
    expect(notify_level_changes(state, channel, "every_message")).toHaveLength(3);
});
