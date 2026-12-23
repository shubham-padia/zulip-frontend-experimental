// @vitest-environment jsdom

import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {toggle_focused_topic_mute, toggle_topic_mute} from "../../src/hotkeys/toggle_topic_mute.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";

function setup(): {
    state: AppState;
    set_policy: ReturnType<typeof vi.fn<AppActions["set_topic_visibility_policy"]>>;
} {
    return {
        state: make_app_state(),
        set_policy: vi.fn<AppActions["set_topic_visibility_policy"]>(async () => {
            await Promise.resolve();
        }),
    };
}

describe("toggle_topic_mute", () => {
    it("says that it muted the topic, and can undo it", async () => {
        const {state, set_policy} = setup();
        const actions = {set_topic_visibility_policy: set_policy};
        await toggle_topic_mute(state, actions, 9, "lunch");
        expect(set_policy).toHaveBeenLastCalledWith(9, "lunch", "muted");
        flush();
        const notice = hotkey_feedback(state).current();
        expect(notice).toMatchObject({
            title: "Topic muted",
            text: "You have muted Denmark > lunch.",
        });
        notice!.action!.run();
        expect(set_policy).toHaveBeenLastCalledWith(9, "lunch", undefined);
        await vi.waitFor(() => {
            flush();
            expect(hotkey_feedback(state).current()).toBeUndefined();
        });
    });

    it("says why it could not mute the topic", async () => {
        const {state, set_policy} = setup();
        set_policy.mockRejectedValue(new Error("offline"));
        await toggle_topic_mute(state, {set_topic_visibility_policy: set_policy}, 9, "lunch");
        flush();
        expect(hotkey_feedback(state).current()?.title).toBeUndefined();
        expect(hotkey_feedback(state).current()?.text).toBeDefined();
    });
});

describe("toggle_focused_topic_mute", () => {
    afterEach(() => {
        document.body.replaceChildren();
    });

    // Presses a key on a row, and returns whether it changed the topic.
    function press(row: string, init: KeyboardEventInit): boolean {
        document.body.innerHTML = `<div ${row}><button></button></div>`;
        const {state, set_policy} = setup();
        let changed = false;
        document.body.addEventListener(
            "keydown",
            (event) => {
                changed = toggle_focused_topic_mute(event, state, {
                    set_topic_visibility_policy: set_policy,
                });
            },
            {once: true},
        );
        const event = new KeyboardEvent("keydown", {bubbles: true, cancelable: true, ...init});
        document.querySelector("button")!.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(changed);
        expect(set_policy).toHaveBeenCalledTimes(changed ? 1 : 0);
        return changed;
    }

    const topic_row = 'data-channel-id="9" data-topic="lunch"';

    it("mutes the topic of the row", () => {
        expect(press(topic_row, {key: "M", shiftKey: true})).toBe(true);
        // M on a Russian keyboard.
        expect(press(topic_row, {key: "Ь", code: "KeyM", shiftKey: true})).toBe(true);
        // General chat is a topic too.
        expect(press('data-channel-id="9" data-topic=""', {key: "M", shiftKey: true})).toBe(true);
    });

    it("does nothing on other rows, or for other keys", () => {
        expect(press('data-channel-id="9"', {key: "M", shiftKey: true})).toBe(false);
        // The user is not subscribed to the channel.
        expect(press('data-channel-id="99" data-topic="x"', {key: "M", shiftKey: true})).toBe(
            false,
        );
        expect(press(topic_row, {key: "m"})).toBe(false);
        expect(press(topic_row, {key: "M", shiftKey: true, ctrlKey: true})).toBe(false);
    });
});
