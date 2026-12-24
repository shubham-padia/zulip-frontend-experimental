// @vitest-environment jsdom

import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {close_login_prompt, login_prompt} from "../../src/login/login_prompt.ts";
import {guard_spectator_hash, spectator_access} from "../../src/routing/spectator_hash.ts";
import {make_app_state} from "../fixtures/app_state.ts";

const state = make_app_state({is_spectator: true});

describe("spectator_access", () => {
    it.each([
        "",
        "#",
        "#recent",
        "#recent_topics",
        "#feed",
        "#all_messages",
        "#message-formatting",
        "#search-operators",
        "#about-zulip",
        "#keyboard-shortcuts",
        "#narrow/channel/9-Denmark",
        "#narrow/channel/9-Denmark/topic/lunch/with/5",
        "#narrow/channel/9-Denmark/topic/lunch/near/5",
        "#narrow/search/dinner",
        "#narrow/has/link/sender/8-King-Hamlet",
        "#narrow/is/resolved",
        "#narrow/id/42",
        "#narrow/near/100",
        "#narrow/with/5",
        "#topics/channel/9-Denmark",
    ])("shows %s", (hash) => {
        expect(spectator_access(hash, state)).toBe("public");
    });

    it.each([
        "#narrow/channel/99-secret",
        "#narrow/channel/99-secret/topic/plans",
        "#topics/channel/99-secret",
    ])("knows that %s is not public", (hash) => {
        expect(spectator_access(hash, state)).toBe("private");
    });

    it.each([
        "#inbox",
        "#drafts",
        "#settings/profile",
        "#channels/subscribed",
        "#narrow/is/starred",
        "#narrow/in/home",
        "#narrow/dm/8-King-Hamlet",
        "#narrow/dm-including/8-King-Hamlet",
        "#narrow/channel/99-secret/is/starred",
        "#narrow/nonsense/x",
    ])("knows that %s takes an account", (hash) => {
        expect(spectator_access(hash, state)).toBe("account");
    });
});

describe("guard_spectator_hash", () => {
    let controller: AbortController;

    beforeEach(() => {
        controller = new AbortController();
    });

    afterEach(() => {
        controller.abort();
        close_login_prompt();
        flush();
        window.history.replaceState(null, "", "/");
    });

    function start_at(hash: string): void {
        window.history.replaceState(null, "", hash === "" ? "/" : hash);
        guard_spectator_hash(state, controller.signal);
        flush();
    }

    async function go_to(hash: string): Promise<void> {
        const changed = new Promise((resolve) => {
            window.addEventListener("hashchange", resolve, {once: true});
        });
        window.location.hash = hash;
        await changed;
        flush();
    }

    it("goes back to the last public view, and asks to log in", async () => {
        start_at("#feed");
        expect(login_prompt()).toBeUndefined();
        await go_to("#narrow/dm/8-King-Hamlet");
        expect(window.location.hash).toBe("#feed");
        expect(login_prompt()).toEqual({
            hash: "#narrow/dm/8-King-Hamlet",
            is_private_conversation: false,
        });
        close_login_prompt();
        await go_to("#recent");
        await go_to("#settings/profile");
        expect(window.location.hash).toBe("#recent");
        expect(login_prompt()).toEqual({
            hash: "#settings/profile",
            is_private_conversation: false,
        });
    });

    it("stays at a private channel, which logging in would open", async () => {
        start_at("#feed");
        await go_to("#narrow/channel/99-secret/topic/plans");
        expect(window.location.hash).toBe("#narrow/channel/99-secret/topic/plans");
        expect(login_prompt()).toEqual({
            hash: "#narrow/channel/99-secret/topic/plans",
            is_private_conversation: true,
        });
    });

    it("starts at the home view from a link that takes an account", () => {
        start_at("#narrow/is/starred");
        expect(window.location.hash).toBe("");
        expect(login_prompt()?.hash).toBe("#narrow/is/starred");
    });

    it("stops with the session", async () => {
        start_at("");
        controller.abort();
        await go_to("#inbox");
        expect(window.location.hash).toBe("#inbox");
        expect(login_prompt()).toBeUndefined();
    });
});
