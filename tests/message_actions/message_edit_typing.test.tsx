import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {
    create_edit_typing_status,
    message_edit_typing_notifications_enabled,
} from "../../src/message_actions/message_edit_typing.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {
    clean_up_feed_environment,
    control,
    press,
    render_feed,
    row,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";

beforeEach(setup_feed_environment);
afterEach(clean_up_feed_environment);

describe("create_edit_typing_status", () => {
    const periods = {started_wait: 10_000, stopped_wait: 5000};

    // A worker with a clock and timers the test moves by hand.
    function setup(): {
        status: ReturnType<typeof create_edit_typing_status>;
        sent: string[];
        advance: (milliseconds: number) => void;
    } {
        let now = 0;
        let next_timer = 1;
        const timers = new Map<number, {at: number; callback: () => void}>();
        const sent: string[] = [];
        const status = create_edit_typing_status({
            now: () => now,
            notify(op) {
                sent.push(op);
            },
            set_timeout(callback, milliseconds) {
                const timer = next_timer;
                next_timer += 1;
                timers.set(timer, {at: now + milliseconds, callback});
                return timer;
            },
            clear_timeout(timer) {
                timers.delete(timer);
            },
        });
        return {
            status,
            sent,
            advance(milliseconds) {
                now += milliseconds;
                for (const [timer, {at, callback}] of timers) {
                    if (at <= now) {
                        timers.delete(timer);
                        callback();
                    }
                }
            },
        };
    }

    it("starts at once, repeats the start while typing, and stops on a pause", () => {
        const {status, sent, advance} = setup();
        status.on_input(periods);
        expect(sent).toEqual(["start"]);
        for (let i = 0; i < 3; i += 1) {
            advance(4000);
            status.on_input(periods);
        }
        expect(sent).toEqual(["start", "start"]);
        advance(4999);
        expect(sent).toEqual(["start", "start"]);
        advance(1);
        expect(sent).toEqual(["start", "start", "stop"]);
        status.on_input(periods);
        expect(sent).toEqual(["start", "start", "stop", "start"]);
    });

    it("stops only after a start", () => {
        const {status, sent} = setup();
        status.stop();
        expect(sent).toEqual([]);
        status.on_input(periods);
        status.stop();
        status.stop();
        expect(sent).toEqual(["start", "stop"]);
    });
});

describe("message_edit_typing_notifications_enabled", () => {
    it("follows the setting for the message's kind, on servers that have it", () => {
        const state = make_app_state();
        expect(message_edit_typing_notifications_enabled({type: "stream"}, state)).toBe(true);
        expect(message_edit_typing_notifications_enabled({type: "private"}, state)).toBe(true);
        state.user_settings.send_stream_typing_notifications = false;
        expect(message_edit_typing_notifications_enabled({type: "stream"}, state)).toBe(false);
        expect(message_edit_typing_notifications_enabled({type: "private"}, state)).toBe(true);
        state.user_settings.send_private_typing_notifications = false;
        expect(message_edit_typing_notifications_enabled({type: "private"}, state)).toBe(false);
        state.user_settings.send_stream_typing_notifications = true;
        state.realm.zulip_feature_level = 350;
        expect(message_edit_typing_notifications_enabled({type: "stream"}, state)).toBe(false);
    });
});

describe("editing a message", () => {
    function type_in(textarea: HTMLTextAreaElement, text: string): void {
        textarea.value = text;
        textarea.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
    }

    it("tells others the user is editing, and stops when the field closes", async () => {
        const app = await render_feed();
        control(app, 2, "edit").click();
        await settle();
        const textarea = row(app, 2).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!;
        expect(app.actions.typing_calls).toEqual([]);
        type_in(textarea, "Edited");
        type_in(textarea, "Edited again");
        expect(app.actions.typing_calls).toEqual([[{message_id: 2}, "start"]]);
        press("Escape", {}, textarea);
        flush();
        expect(app.actions.typing_calls).toEqual([
            [{message_id: 2}, "start"],
            [{message_id: 2}, "stop"],
        ]);
        app.dispose();
    });

    it("sends nothing when the user turned typing notifications off", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.user_settings.send_stream_typing_notifications = false;
        });
        control(app, 2, "edit").click();
        await settle();
        const textarea = row(app, 2).querySelector<HTMLTextAreaElement>(".message-edit-textarea")!;
        type_in(textarea, "Edited");
        press("Escape", {}, textarea);
        flush();
        expect(app.actions.typing_calls).toEqual([]);
        app.dispose();
    });
});
