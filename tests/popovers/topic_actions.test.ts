// @vitest-environment jsdom

import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {
    close_resolve_dialog,
    current_narrow,
    do_toggle_topic_resolved,
    is_resolving,
    moving_topic,
    resolve_dialog,
    start_topic_move,
    start_topic_summary,
    stop_topic_move,
    stop_topic_summary,
    summarized_topic,
    toggle_topic_resolved,
} from "../../src/popovers/topic_actions.ts";
import type {AppActions} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_fake_actions} from "../fixtures/fake_actions.ts";

const lunch = {channel_id: 9, topic: "lunch"};

function setup(actions: Partial<AppActions> = {}): ReturnType<typeof make_fake_actions> {
    return {
        ...make_fake_actions(),
        async get_topic_message_id() {
            await Promise.resolve();
            return 30;
        },
        ...actions,
    };
}

function refusing(error: Error): Partial<AppActions> {
    return {
        async toggle_topic_resolved() {
            await Promise.resolve();
            throw error;
        },
    };
}

afterEach(() => {
    close_resolve_dialog();
    window.location.hash = "";
    flush();
});

it("opens one topic's move dialog and summary", () => {
    start_topic_move(lunch);
    start_topic_summary(lunch);
    flush();
    expect(moving_topic()).toEqual(lunch);
    expect(summarized_topic()).toEqual(lunch);
    stop_topic_move();
    stop_topic_summary();
    flush();
    expect(moving_topic()).toBeUndefined();
    expect(summarized_topic()).toBeUndefined();
});

it("reads the narrow on screen from the URL", () => {
    window.location.hash = "#narrow/channel/9-Denmark/topic/lunch";
    expect(current_narrow(make_app_state())).toEqual({kind: "topic", ...lunch});
    window.location.hash = "#settings/profile";
    expect(current_narrow(make_app_state())).toBeUndefined();
});

describe("toggle_topic_resolved", () => {
    const first_time = {one_time_notices: {intro_resolve_topic: true}} as const;

    it("explains what resolving does the first time", async () => {
        const actions = setup();
        await toggle_topic_resolved(first_time, actions, lunch, 30);
        flush();
        expect(resolve_dialog()).toEqual({kind: "intro", topic: lunch, message_id: 30});
        expect(actions.calls).toEqual([["mark_one_time_notice_as_read", "intro_resolve_topic"]]);
    });

    it("explains it even if that cannot be remembered", async () => {
        const actions = setup({
            async mark_one_time_notice_as_read() {
                await Promise.resolve();
                throw new Error("offline");
            },
        });
        await toggle_topic_resolved(first_time, actions, lunch);
        flush();
        expect(resolve_dialog()).toMatchObject({kind: "intro"});
    });

    it("resolves without a word later, and unresolves", async () => {
        const actions = setup();
        await toggle_topic_resolved({one_time_notices: {}}, actions, lunch, 31);
        await toggle_topic_resolved(first_time, actions, {channel_id: 9, topic: "✔ lunch"}, 31);
        flush();
        expect(resolve_dialog()).toBeUndefined();
        expect(actions.calls).toEqual([
            ["toggle_topic_resolved", 31, "lunch"],
            ["toggle_topic_resolved", 31, "✔ lunch"],
        ]);
    });
});

describe("do_toggle_topic_resolved", () => {
    it("asks the server for a message of the topic", async () => {
        const actions = setup();
        await do_toggle_topic_resolved(actions, lunch, undefined);
        expect(actions.calls).toEqual([["toggle_topic_resolved", 30, "lunch"]]);
        // The topic has no messages any more.
        const empty = setup({
            async get_topic_message_id() {
                await Promise.resolve();
                return undefined;
            },
        });
        await do_toggle_topic_resolved(empty, lunch, undefined);
        expect(empty.calls).toEqual([]);
        flush();
        expect(is_resolving(lunch)).toBe(false);
    });

    it("waits for the server, under either name", async () => {
        const {promise, resolve} = Promise.withResolvers<undefined>();
        const toggle = vi.fn(async () => {
            await promise;
        });
        const actions = setup({toggle_topic_resolved: toggle});
        const done = do_toggle_topic_resolved(actions, lunch, 30);
        flush();
        expect(is_resolving(lunch)).toBe(true);
        expect(is_resolving({channel_id: 9, topic: "✔ lunch"})).toBe(true);
        expect(is_resolving({channel_id: 9, topic: "dinner"})).toBe(false);
        await do_toggle_topic_resolved(actions, lunch, 30);
        expect(toggle).toHaveBeenCalledOnce();
        resolve(undefined);
        await done;
        flush();
        expect(is_resolving(lunch)).toBe(false);
    });

    it("tells when the topic is too old, and passes on other errors", async () => {
        const too_old = new ApiError({
            msg: "You only have permission to move the 1/3 most recent messages in this topic.",
            code: "MOVE_MESSAGES_TIME_LIMIT_EXCEEDED",
            http_status: 400,
            body: {
                first_message_id_allowed_to_move: 32,
                total_messages_in_topic: 3,
                total_messages_allowed_to_move: 1,
            },
        });
        await do_toggle_topic_resolved(setup(refusing(too_old)), lunch, 30);
        flush();
        expect(resolve_dialog()).toEqual({kind: "time_limit", is_resolved: false});
        await expect(
            do_toggle_topic_resolved(setup(refusing(new Error("offline"))), lunch, 30),
        ).rejects.toThrow("offline");
        flush();
        expect(is_resolving(lunch)).toBe(false);
    });
});
