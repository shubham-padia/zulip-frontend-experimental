import {afterEach, expect, it, vi} from "vitest";

import {run_compose_command} from "../../src/compose/compose_commands.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {
    json_response,
    request_params,
    stub_fetch_routes,
    success_response,
} from "../fixtures/fetch.ts";

const account = {csrf_token: "token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

function sent_commands(fetch_mock: ReturnType<typeof stub_fetch_routes>): (string | undefined)[] {
    return fetch_mock.mock.calls.map(([, init]) => request_params(init)["command"]);
}

it.each([
    ["/dark", "/dark", "Dark theme", "Light theme", "/light"],
    [" /night\n", "/dark", "Dark theme", "Light theme", "/light"],
    ["/light", "/light", "Light theme", "Dark theme", "/dark"],
    ["/day", "/light", "Light theme", "Dark theme", "/dark"],
])("switches the theme with %j, and back", async (typed, command, title, other, undo) => {
    const state = make_app_state();
    const fetch_mock = stub_fetch_routes({
        "/json/zcommand": () => success_response({msg: "Changed! Type `/other`."}),
    });
    expect(run_compose_command(state, account, typed)).toBe(true);
    const feedback = hotkey_feedback(state);
    await vi.waitFor(() => {
        expect(feedback.current()).toMatchObject({title, text: "Changed! Type /other."});
    });
    const {action} = feedback.current()!;
    expect(action!.label).toBe(other);
    action!.run();
    await vi.waitFor(() => {
        expect(sent_commands(fetch_mock)).toEqual([command, undo]);
    });
});

it("measures how fast the server answers", async () => {
    const state = make_app_state();
    stub_fetch_routes({"/json/zcommand": () => success_response({msg: ""})});
    expect(run_compose_command(state, account, "/ping")).toBe(true);
    await vi.waitFor(() => {
        expect(hotkey_feedback(state).current()?.text).toMatch(/^Ping time: \d+ ms$/);
    });
});

it("says why a command failed", async () => {
    const state = make_app_state();
    stub_fetch_routes({
        "/json/zcommand": () =>
            json_response(400, {result: "error", msg: "No such command", code: "BAD_REQUEST"}),
    });
    run_compose_command(state, account, "/dark");
    await vi.waitFor(() => {
        expect(hotkey_feedback(state).current()?.text).toBe("No such command");
    });
});

it.each(["/me waves", "/poll Lunch?", "/dark please", "dark"])(
    "leaves %j to be sent as a message",
    (typed) => {
        const fetch_mock = stub_fetch_routes({});
        expect(run_compose_command(make_app_state(), account, typed)).toBe(false);
        expect(fetch_mock).not.toHaveBeenCalled();
    },
);
