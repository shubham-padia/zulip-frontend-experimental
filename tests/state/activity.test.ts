// @vitest-environment jsdom

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {start_activity} from "../../src/state/activity.ts";
import {client_activity} from "../../src/state/client_activity.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import type {FetchMock} from "../fixtures/server_payloads.ts";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

let controller: AbortController;

beforeEach(() => {
    vi.useFakeTimers();
    controller = new AbortController();
});

afterEach(() => {
    controller.abort();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function start(has_focus: boolean, state: AppState = make_app_state()): AppState {
    vi.spyOn(document, "hasFocus").mockReturnValue(has_focus);
    start_activity({
        account,
        state,
        update(change) {
            change(state);
        },
        signal: controller.signal,
    });
    return state;
}

function sent(fetch_mock: FetchMock): Record<string, string>[] {
    return requests_of(fetch_mock).map(({method, path, params}) => {
        expect(`${method} ${path}`).toBe("POST /users/me/presence");
        return params;
    });
}

const presence_reply = success({
    presences: {"8": {active_timestamp: 1990, idle_timestamp: 1990}},
    server_timestamp: 2000,
    presence_last_update_id: 43,
});

describe("start_activity", () => {
    it("tells the app whether the user is active", async () => {
        stub_fetch_sequence([success(), success(), success(), success(), success(), success()]);
        const state = start(false);
        expect(client_activity(state).is_active).toBe(false);
        window.dispatchEvent(new Event("mousemove"));
        expect(client_activity(state).is_active).toBe(true);
        await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
        expect(client_activity(state).is_active).toBe(false);
    });

    it("reports the user at once, then fetches others' presence each interval", async () => {
        const fetch_mock = stub_fetch_sequence([success(), presence_reply, success()]);
        const state = start(true, make_app_state({presence_last_update_id: 42}));
        await vi.advanceTimersByTimeAsync(0);
        expect(sent(fetch_mock)).toEqual([
            {status: "active", ping_only: "true", new_user_input: "true"},
        ]);

        // The fixture's ping interval is 60 seconds.
        await vi.advanceTimersByTimeAsync(60_000);
        expect(sent(fetch_mock)[1]).toEqual({
            status: "active",
            ping_only: "false",
            new_user_input: "false",
            last_update_id: "42",
        });
        expect(state.presences[8]).toEqual({
            active_timestamp: 1990,
            idle_timestamp: 1990,
            server_timestamp: 2000,
        });
        expect(state.presence_last_update_id).toBe(43);

        window.dispatchEvent(new Event("keydown"));
        await vi.advanceTimersByTimeAsync(60_000);
        expect(sent(fetch_mock)[2]).toMatchObject({last_update_id: "43"});
    });

    it("goes idle five minutes after the last input, and active on new input", async () => {
        const fetch_mock = stub_fetch_sequence([
            success(),
            ...Array.from({length: 10}, () => presence_reply),
            success(),
        ]);
        start(true);
        await vi.advanceTimersByTimeAsync(4 * 60_000);
        window.dispatchEvent(new Event("wheel"));
        // Input pushes the idle time back.
        await vi.advanceTimersByTimeAsync(4 * 60_000);
        expect(sent(fetch_mock).at(-1)?.["status"]).toBe("active");
        await vi.advanceTimersByTimeAsync(2 * 60_000);
        expect(sent(fetch_mock).at(-1)?.["status"]).toBe("idle");
        expect(fetch_mock).toHaveBeenCalledTimes(11);

        document.dispatchEvent(new Event("mousemove", {bubbles: true}));
        await vi.advanceTimersByTimeAsync(0);
        expect(sent(fetch_mock).at(-1)).toEqual({
            status: "active",
            ping_only: "true",
            new_user_input: "true",
        });
    });

    it("asks Zulip's desktop app whether the user is at their computer", async () => {
        const fetch_mock = stub_fetch_sequence([success(), presence_reply]);
        const get_idle_on_system = vi.fn(() => false);
        vi.stubGlobal("electron_bridge", {get_idle_on_system});
        start(false);
        await vi.advanceTimersByTimeAsync(0);
        get_idle_on_system.mockReturnValue(true);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(sent(fetch_mock).map(({status}) => status)).toEqual(["active", "idle"]);
    });

    it("starts idle in a window without focus", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        start(false);
        await vi.advanceTimersByTimeAsync(0);
        expect(sent(fetch_mock)[0]?.["status"]).toBe("idle");
        window.dispatchEvent(new Event("focus"));
        window.dispatchEvent(new Event("mousedown"));
        await vi.advanceTimersByTimeAsync(0);
        // Only the change to active is reported.
        expect(sent(fetch_mock).map((params) => params["status"])).toEqual(["idle", "active"]);
    });

    it("keeps going after a failed request", async () => {
        const fetch_mock = stub_fetch_sequence([
            new TypeError("offline"),
            [500, {result: "error", msg: "Internal error"}],
            presence_reply,
        ]);
        const state = start(true);
        await vi.advanceTimersByTimeAsync(120_000);
        expect(fetch_mock).toHaveBeenCalledTimes(3);
        // Input since the last successful request is still reported.
        expect(sent(fetch_mock)[2]?.["new_user_input"]).toBe("true");
        expect(state.presence_last_update_id).toBe(43);
    });

    it("stops when aborted", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        start(false);
        await vi.advanceTimersByTimeAsync(0);
        controller.abort();
        window.dispatchEvent(new Event("keydown"));
        await vi.advanceTimersByTimeAsync(10 * 60_000);
        expect(fetch_mock).toHaveBeenCalledTimes(1);
    });
});
