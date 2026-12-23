// @vitest-environment jsdom

import {type Accessor, createRoot, flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {create_steps_to_view_before, leave_card_view} from "../../src/routing/history_depth.ts";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
});

function track(): Accessor<number> {
    return createRoot((root_dispose) => {
        dispose = root_dispose;
        const steps = create_steps_to_view_before();
        flush();
        return steps;
    });
}

async function go(hash: string): Promise<void> {
    window.location.hash = hash;
    await new Promise((resolve) => {
        window.addEventListener("hashchange", resolve, {once: true});
    });
    flush();
}

async function go_to_entry(steps: number, hash: string): Promise<void> {
    window.history.go(steps);
    await vi.waitFor(() => {
        expect(window.location.hash).toBe(hash);
    });
    flush();
}

describe("create_steps_to_view_before", () => {
    it("leads to the entry before, back and forward", async () => {
        window.history.replaceState(null, "");
        const steps = track();
        expect(steps()).toBe(0);
        await go("#inbox");
        expect(steps()).toBe(1);
        await go("#recent");
        expect(steps()).toBe(1);

        await go_to_entry(-2, "");
        expect(steps()).toBe(0);
        await go_to_entry(2, "#recent");
        expect(steps()).toBe(1);
    });

    it("skips the overlays that were closed since", async () => {
        await go("#inbox");
        window.history.replaceState(null, "");
        const steps = track();
        await go("#recent");
        await go("#settings/profile");
        await go("#settings/preferences");
        await go("#recent");
        expect(steps()).toBe(4);
        await go("#about-zulip");
        await go("#recent");
        expect(steps()).toBe(6);
        // A link in an overlay leaves the view behind it.
        await go("#user/8");
        await go("#feed");
        expect(steps()).toBe(2);

        await go_to_entry(-2, "#recent");
        expect(steps()).toBe(6);
        await go_to_entry(-6, "#inbox");
        expect(steps()).toBe(0);
    });

    it("leads nowhere when the view shown last comes later", async () => {
        window.history.replaceState(null, "");
        const steps = track();
        await go("#settings/profile");
        await go("#inbox");
        await go("#recent");
        await go_to_entry(-2, "#settings/profile");
        await go("#drafts");
        expect(steps()).toBe(0);
    });

    it("picks up an entry's place after a reload", async () => {
        await go("#feed");
        const place = {zulip_history_depth: 5, zulip_depth_of_view_before: 2, other: "kept"};
        window.history.replaceState(place, "");
        const steps = track();
        expect(steps()).toBe(3);
        await go("#inbox");
        expect(steps()).toBe(1);
        await go_to_entry(-1, "#feed");
        expect(window.history.state).toEqual(place);
        expect(steps()).toBe(3);
    });
});

describe("leave_card_view", () => {
    async function leave(): Promise<string> {
        await new Promise((resolve) => {
            window.addEventListener("hashchange", resolve, {once: true});
            leave_card_view();
        });
        flush();
        return window.location.hash;
    }

    it("goes back to the entry of the view before, past other cards and overlays", async () => {
        await go("#recent");
        window.history.replaceState({zulip_history_depth: 2, other: "kept"}, "");
        track();
        await go("#drafts");
        await go("#settings/profile");
        await go("#scheduled");
        expect(await leave()).toBe("#recent");
        expect(window.history.state).toEqual({zulip_history_depth: 2, other: "kept"});
    });

    it("goes to the home view in an app opened at the cards", async () => {
        await go("#reminders");
        window.history.replaceState(null, "");
        track();
        expect(await leave()).toBe("");
    });

    it("goes to the view shown last when it isn't before the cards", async () => {
        await go("#drafts");
        window.history.replaceState(null, "");
        track();
        await go("#inbox");
        window.history.back();
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#drafts");
        });
        flush();
        expect(await leave()).toBe("#inbox");
    });
});
