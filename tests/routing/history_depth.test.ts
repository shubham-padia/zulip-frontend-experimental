// @vitest-environment jsdom

import {type Accessor, createRoot, flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {
    close_overlay,
    create_steps_to_view_before,
    go_back_in_overlay,
    leave_card_view,
    leave_overlay,
} from "../../src/routing/history_depth.ts";
import {replace_hash} from "../../src/routing/history_entry.ts";
import {create_location_hash} from "../../src/routing/narrow_route.ts";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
});

function track(): Accessor<number> {
    return createRoot((root_dispose) => {
        dispose = root_dispose;
        create_location_hash();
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

// Waits for the browser to have gone where the action leads.
async function hash_after(action: () => void): Promise<string> {
    await new Promise((resolve) => {
        window.addEventListener("hashchange", resolve, {once: true});
        action();
    });
    flush();
    return window.location.hash;
}

// Closing in an earlier entry goes there and gives it another hash,
// each with an event.
async function second_hashchange(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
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

    it("leads past the overlay that the user jumped back to", async () => {
        await go("#narrow/is/starred");
        window.history.replaceState(null, "");
        const steps = track();
        await go("#settings/profile");
        await go("#inbox");
        await go("#recent");
        await go_to_entry(-2, "#settings/profile");
        await go("#drafts");
        expect(steps()).toBe(2);
        await go_to_entry(-2, "#narrow/is/starred");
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
    it("goes back to the entry of the view before, past other cards and overlays", async () => {
        await go("#recent");
        window.history.replaceState({zulip_history_depth: 2, other: "kept"}, "");
        track();
        await go("#drafts");
        await go("#settings/profile");
        await go("#scheduled");
        expect(await hash_after(leave_card_view)).toBe("#recent");
        expect(window.history.state).toEqual({zulip_history_depth: 2, other: "kept"});
    });

    it("goes to the home view in an app opened at the cards", async () => {
        await go("#reminders");
        window.history.replaceState(null, "");
        track();
        expect(await hash_after(leave_card_view)).toBe("");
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
        expect(await hash_after(leave_card_view)).toBe("#inbox");
    });
});

describe("an overlay with a URL", () => {
    // Opens the app at a view, after another one.
    async function open_at_view(): Promise<void> {
        window.history.replaceState(null, "", "#inbox");
        track();
        await go("#feed");
    }

    it("closes from any of its pages, to the entry it was opened from", async () => {
        await open_at_view();
        await go("#channels/subscribed");
        await go("#channels/9/Denmark/general");
        expect(await hash_after(leave_overlay)).toBe("#feed");
        expect(
            await hash_after(() => {
                window.history.back();
            }),
        ).toBe("#inbox");
    });

    it("leads Back through its pages and out of it", async () => {
        await open_at_view();
        await go("#channels/subscribed");
        await go("#channels/9/Denmark/general");
        expect(await hash_after(go_back_in_overlay)).toBe("#channels/subscribed");
        expect(await hash_after(go_back_in_overlay)).toBe("#feed");
        expect(
            await hash_after(() => {
                window.history.back();
            }),
        ).toBe("#inbox");
    });

    it("closes in the entry it was opened at, when nothing came before", async () => {
        window.history.replaceState(null, "", "#");
        track();
        dispose?.();
        for (const close of [leave_overlay, go_back_in_overlay]) {
            window.history.replaceState(null, "", "#settings/profile");
            track();
            const entry_count = window.history.length;
            expect(await hash_after(close)).toBe("");
            expect(window.history.length).toBe(entry_count);
            dispose?.();
        }
    });

    it("closes to the view behind it after the browser's Back", async () => {
        await open_at_view();
        await go("#settings/profile");
        await go("#recent");
        await go_to_entry(-1, "#settings/profile");
        const entry_count = window.history.length;
        expect(await hash_after(leave_overlay)).toBe("#recent");
        expect(window.history.length).toBe(entry_count);
        await go_to_entry(-1, "#feed");
    });

    it("leaves none of its pages behind when it closes after the browser's Back", async () => {
        await open_at_view();
        await go("#settings/profile");
        await go("#recent");
        await go_to_entry(-1, "#settings/profile");
        await go("#settings/notifications");
        const seen: string[] = [];
        const note = (): void => {
            seen.push(window.location.hash);
        };
        window.addEventListener("hashchange", note);
        expect(await hash_after(leave_overlay)).toBe("#recent");
        await second_hashchange();
        window.removeEventListener("hashchange", note);
        expect(new Set(seen)).toEqual(new Set(["#recent"]));
        await go_to_entry(-1, "#feed");
    });

    it("leaves none of its pages behind in an app opened at it", async () => {
        window.history.replaceState(null, "", "#");
        track();
        dispose?.();
        window.history.replaceState(null, "", "#channels/subscribed");
        track();
        await go("#channels/9/Denmark/general");
        expect(await hash_after(go_back_in_overlay)).toBe("#channels/subscribed");
        await go_to_entry(1, "#channels/9/Denmark/general");
        expect(await hash_after(leave_overlay)).toBe("");
        expect(window.history.state).toEqual({zulip_history_depth: 0});
        await second_hashchange();
    });

    it("closes to the view before after a reload and another page", async () => {
        await open_at_view();
        await go("#settings/profile");
        dispose?.();
        track();
        await go("#settings/notifications");
        expect(await hash_after(leave_overlay)).toBe("#feed");
    });

    it("closes once, however often it is asked to", async () => {
        await open_at_view();
        await go("#user/8");
        const closed = close_overlay();
        leave_overlay();
        leave_overlay();
        await closed;
        expect(window.location.hash).toBe("#feed");
        expect(close_overlay()).toBeUndefined();
    });

    it("leaves for the view that what closed it opens", async () => {
        await open_at_view();
        await go("#user/8");
        leave_overlay();
        await go("#settings/profile");
        expect(window.location.hash).toBe("#settings/profile");
        // It can still be closed, after the profile.
        expect(await hash_after(go_back_in_overlay)).toBe("#user/8");
    });

    it("keeps the place of an entry that gets another hash", async () => {
        await open_at_view();
        await go("#settings");
        expect(
            await hash_after(() => {
                replace_hash("#settings/profile");
            }),
        ).toBe("#settings/profile");
        expect(await hash_after(leave_overlay)).toBe("#feed");
    });

    it("can be closed again after the browser did not go back", async () => {
        await open_at_view();
        await go("#user/8");
        vi.useFakeTimers();
        const go_back = vi.spyOn(window.history, "go").mockReturnValue();
        leave_overlay();
        vi.runAllTimers();
        expect(go_back).toHaveBeenCalledExactlyOnceWith(-1);
        go_back.mockRestore();
        vi.useRealTimers();
        expect(await hash_after(leave_overlay)).toBe("#feed");
    });
});
