// @vitest-environment jsdom

import {type Accessor, createRoot, flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {create_history_depth, leave_card_view} from "../../src/routing/history_depth.ts";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
});

function track(): Accessor<number> {
    return createRoot((root_dispose) => {
        dispose = root_dispose;
        const depth = create_history_depth();
        flush();
        return depth;
    });
}

async function go(hash: string): Promise<void> {
    window.location.hash = hash;
    await new Promise((resolve) => {
        window.addEventListener("hashchange", resolve, {once: true});
    });
    flush();
}

describe("create_history_depth", () => {
    it("counts this app's entries, back and forward", async () => {
        window.history.replaceState(null, "");
        const depth = track();
        expect(depth()).toBe(0);
        await go("#inbox");
        expect(depth()).toBe(1);
        await go("#recent");
        expect(depth()).toBe(2);

        window.history.back();
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#inbox");
        });
        flush();
        expect(depth()).toBe(1);
        window.history.forward();
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#recent");
        });
        flush();
        expect(depth()).toBe(2);
    });

    it("picks up the depth of an entry after a reload", async () => {
        await go("#feed");
        window.history.replaceState({zulip_history_depth: 3, other: "kept"}, "");
        const depth = track();
        expect(depth()).toBe(3);
        await go("#inbox");
        expect(depth()).toBe(4);
        window.history.back();
        await vi.waitFor(() => {
            expect(window.history.state).toEqual({zulip_history_depth: 3, other: "kept"});
        });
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
