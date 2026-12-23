import {describe, expect, it} from "vitest";

import {
    get_unmatched_streams_for_notification_settings,
    receives_notifications,
} from "../../src/state/channel_notifications.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";

const denmark = make_channel({stream_id: 9, name: "Denmark"});

describe("receives_notifications", () => {
    it("follows the user's setting where the channel has none", () => {
        const state = make_app_state({channels: {9: denmark}});
        state.user_settings.enable_stream_push_notifications = true;
        expect(receives_notifications(9, "push_notifications", state)).toBe(true);
        expect(receives_notifications(9, "email_notifications", state)).toBe(false);
    });

    it("prefers the channel's own setting", () => {
        const state = make_app_state({
            channels: {
                9: {...denmark, push_notifications: false, email_notifications: true},
            },
        });
        state.user_settings.enable_stream_push_notifications = true;
        expect(receives_notifications(9, "push_notifications", state)).toBe(false);
        expect(receives_notifications(9, "email_notifications", state)).toBe(true);
    });

    it("is false in a channel the user is not subscribed to", () => {
        const state = make_app_state({channels: {}});
        state.user_settings.enable_stream_push_notifications = true;
        expect(receives_notifications(9, "push_notifications", state)).toBe(false);
    });
});

it("finds channels whose settings differ from the user's", () => {
    const state = make_app_state({
        channels: {
            9: {...denmark, email_notifications: true},
            10: make_channel({stream_id: 10, name: "design", push_notifications: false}),
            11: make_channel({stream_id: 11, name: "all", desktop_notifications: true}),
        },
    });
    const names = (): string[] =>
        get_unmatched_streams_for_notification_settings(state).map(({name}) => name);
    expect(names()).toEqual(["all", "Denmark"]);
    state.user_settings.enable_stream_email_notifications = true;
    expect(names()).toEqual(["all"]);
});
