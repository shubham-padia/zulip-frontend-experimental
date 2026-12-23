// @vitest-environment jsdom

import {type Mock, describe, expect, it, vi} from "vitest";

import type {Narrow} from "../../src/narrow_url.ts";
import {create_desktop_notifications} from "../../src/notifications/desktop_notifications.ts";
import type {MessageNotifier} from "../../src/notifications/message_notifier.ts";
import {
    READ_IN_VIEW_MS,
    create_message_notifier,
} from "../../src/notifications/message_notifier.ts";
import type {AppState, Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {type FakeNotificationApi, make_fake_notification_api} from "../fixtures/notifications.ts";

// Iago (11) is the current user; King Hamlet (8) sends, unread.
function setup(
    messages: Message[],
    options: {narrow?: Narrow; focused?: boolean; state?: Partial<AppState>} = {},
): {
    state: AppState;
    api: FakeNotificationApi;
    notifier: MessageNotifier;
    open_message: Mock;
    play_sound: Mock;
} {
    const state = make_app_state({
        messages: Object.fromEntries(messages.map((message) => [message.id, message])),
        unread_message_ids: Object.fromEntries(messages.map((message) => [message.id, true])),
        ...options.state,
    });
    const api = make_fake_notification_api();
    const open_message = vi.fn();
    const play_sound = vi.fn();
    const notifier = create_message_notifier({
        state,
        desktop: create_desktop_notifications(api),
        current_narrow: () => options.narrow,
        is_focused: () => options.focused ?? false,
        play_sound,
        open_message,
    });
    return {state, api, notifier, open_message, play_sound};
}

describe("create_message_notifier", () => {
    it("notifies about an unread direct message", () => {
        const {api, notifier} = setup([
            make_direct_message({id: 1, content: "<p>hi</p>", avatar_url: "/a.png"}),
        ]);
        notifier.received([1]);
        expect(api.notifications).toMatchObject([
            {
                title: "King Hamlet (to you)",
                options: {body: "hi", icon: "/a.png", tag: "1"},
            },
        ]);
    });

    it("plays the sound for messages that ask for it", () => {
        const {api, notifier, play_sound, state} = setup([
            make_direct_message({id: 1}),
            make_direct_message({id: 2}),
        ]);
        notifier.received([1]);
        expect(play_sound).toHaveBeenCalledTimes(1);
        // The sound and the notification have separate settings.
        state.user_settings.enable_sounds = false;
        notifier.received([2]);
        expect(play_sound).toHaveBeenCalledTimes(1);
        expect(api.open()).toHaveLength(1);
        expect(api.notifications).toHaveLength(2);
        state.user_settings.enable_desktop_notifications = false;
        state.user_settings.enable_sounds = true;
        state.messages[3] = make_direct_message({id: 3});
        state.unread_message_ids[3] = true;
        notifier.received([3]);
        expect(play_sound).toHaveBeenCalledTimes(2);
        expect(api.notifications).toHaveLength(2);
    });

    it("counts the messages of a conversation in one notification", () => {
        const {api, notifier} = setup([make_direct_message({id: 1}), make_direct_message({id: 2})]);
        notifier.received([1, 2]);
        expect(api.open().map((notification) => notification.title)).toEqual([
            "2 messages from King Hamlet (to you)",
        ]);
    });

    it("notifies about a message once, however often it is edited", () => {
        const {api, notifier} = setup([make_direct_message({id: 1})]);
        notifier.received([1]);
        notifier.received([1]);
        expect(api.notifications).toHaveLength(1);
    });

    it("skips messages that are missing, read, not notifiable or not to notify", () => {
        const {api, notifier, state} = setup([
            make_direct_message({id: 1}),
            make_direct_message({id: 2, sender_id: 11}),
            make_channel_message({id: 3}),
        ]);
        Reflect.deleteProperty(state.unread_message_ids, 1);
        notifier.received([1, 2, 3, 99]);
        expect(api.notifications).toEqual([]);
        // A message read when it arrived may notify after an edit
        // mentions the user.
        state.unread_message_ids[1] = true;
        notifier.received([1]);
        expect(api.notifications).toHaveLength(1);
    });

    it("skips a message that the view the user looks at marks as read", () => {
        vi.useFakeTimers();
        const dm = make_direct_message({id: 1});
        for (const narrow of [
            {kind: "dm", user_ids: [8]},
            {kind: "combined_feed"},
        ] satisfies Narrow[]) {
            const {api, notifier, state} = setup([dm], {narrow, focused: true});
            notifier.received([1]);
            Reflect.deleteProperty(state.unread_message_ids, 1);
            vi.advanceTimersByTime(READ_IN_VIEW_MS);
            expect(api.notifications).toEqual([]);
        }
        vi.useRealTimers();
    });

    it("notifies about a message that stays unread in the view", () => {
        vi.useFakeTimers();
        const {api, notifier} = setup([make_direct_message({id: 1})], {
            narrow: {kind: "dm", user_ids: [8]},
            focused: true,
        });
        // An edit in the meantime does not make it notify twice.
        notifier.received([1]);
        notifier.received([1]);
        expect(api.notifications).toEqual([]);
        vi.advanceTimersByTime(READ_IN_VIEW_MS);
        expect(api.notifications).toHaveLength(1);
        vi.useRealTimers();
    });

    it("does not notify after it is disposed of", () => {
        vi.useFakeTimers();
        const {api, notifier} = setup([make_direct_message({id: 1})], {
            narrow: {kind: "dm", user_ids: [8]},
            focused: true,
        });
        notifier.received([1]);
        notifier.dispose();
        vi.advanceTimersByTime(READ_IN_VIEW_MS);
        expect(api.notifications).toEqual([]);
        vi.useRealTimers();
    });

    it("notifies at once where the user does not see the message", () => {
        const dm = make_direct_message({id: 1});
        for (const options of [
            {narrow: {kind: "dm", user_ids: [8]}, focused: false},
            {narrow: {kind: "dm", user_ids: [12]}, focused: true},
            {focused: true},
        ] satisfies {narrow?: Narrow; focused: boolean}[]) {
            const {api, notifier} = setup([dm], options);
            notifier.received([1]);
            expect(api.notifications).toHaveLength(1);
        }
    });

    it("opens the message when clicked", () => {
        vi.spyOn(window, "focus").mockImplementation(() => undefined);
        const {api, notifier, open_message, state} = setup([
            make_channel_message({id: 1, is_mentioned: true, is_mentioned_directly: true}),
        ]);
        notifier.received([1]);
        api.notifications[0]!.click();
        expect(open_message).toHaveBeenCalledWith(state.messages[1]);
        vi.restoreAllMocks();
    });
});
