import {flush} from "solid-js";
import {expect, it} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {report_failure} from "../../src/hotkeys/report_failure.ts";
import {make_app_state} from "../fixtures/app_state.ts";

it("shows why an action failed", async () => {
    const state = make_app_state();
    const feedback = hotkey_feedback(state);
    expect(await report_failure(state, Promise.resolve())).toBe(true);
    flush();
    expect(feedback.current()).toBeUndefined();

    const refused = new ApiError({
        msg: "Channel is archived",
        code: "BAD_REQUEST",
        http_status: 400,
    });
    expect(await report_failure(state, Promise.reject(refused))).toBe(false);
    flush();
    expect(feedback.current()).toEqual({kind: "failed", text: "Channel is archived"});
    feedback.hide();
});

it("says nothing when the app itself stopped the request", async () => {
    const state = make_app_state();
    const aborted = new DOMException("The operation was aborted.", "AbortError");
    expect(await report_failure(state, Promise.reject(aborted))).toBe(false);
    flush();
    expect(hotkey_feedback(state).current()).toBeUndefined();
});
