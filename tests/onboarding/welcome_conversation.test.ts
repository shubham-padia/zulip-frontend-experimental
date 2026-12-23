// @vitest-environment jsdom

import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {open_welcome_conversation} from "../../src/onboarding/welcome_conversation.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";
import {make_fake_actions} from "../fixtures/fake_actions.ts";

beforeEach(() => {
    window.location.hash = "";
});

afterEach(() => {
    window.location.hash = "";
});

function new_user_state(): AppState {
    const state = make_app_state({
        one_time_notices: {narrow_to_dm_with_welcome_bot_new_user: true},
    });
    state.users[6] = make_user({
        user_id: 6,
        full_name: "Welcome Bot",
        email: "welcome-bot@zulip.com",
        is_bot: true,
    });
    return state;
}

async function open(state: AppState): Promise<ReturnType<typeof make_fake_actions>> {
    const actions = make_fake_actions();
    await open_welcome_conversation({state, actions}, Promise.resolve(undefined));
    return actions;
}

const step_read = [["mark_one_time_notice_as_read", "narrow_to_dm_with_welcome_bot_new_user"]];

describe("open_welcome_conversation", () => {
    it("opens Welcome Bot's messages on a new user's first visit", async () => {
        const actions = await open(new_user_state());
        expect(window.location.hash).toBe("#narrow/dm/6-Welcome-Bot");
        expect(actions.calls).toEqual(step_read);
    });

    it("opens again on the visit after the user accepts the terms", async () => {
        const actions = make_fake_actions();
        const terms_accepted = Promise.withResolvers<undefined>();
        const opening = open_welcome_conversation(
            {state: new_user_state(), actions},
            terms_accepted.promise,
        );
        expect(window.location.hash).toBe("#narrow/dm/6-Welcome-Bot");
        await Promise.resolve();
        expect(actions.calls).toEqual([]);
        terms_accepted.resolve(undefined);
        await opening;
        expect(actions.calls).toEqual(step_read);
    });

    it("leaves a link to another view alone", async () => {
        window.location.hash = "#recent";
        const actions = await open(new_user_state());
        expect(window.location.hash).toBe("#recent");
        expect(actions.calls).toEqual(step_read);
    });

    it("does nothing without the bot, or on later visits", async () => {
        const state = new_user_state();
        delete state.users[6];
        await open(state);
        expect(window.location.hash).toBe("");
        expect((await open(make_app_state())).calls).toEqual([]);
        expect(window.location.hash).toBe("");
    });
});
