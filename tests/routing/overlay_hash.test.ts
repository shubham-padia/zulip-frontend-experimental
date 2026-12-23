// @vitest-environment jsdom

import {createRoot, flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import {create_location_hash} from "../../src/routing/narrow_route.ts";
import {create_overlay_hash} from "../../src/routing/overlay_hash.ts";

// jsdom tells of a new hash in a later task.
async function next_task(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    window.location.hash = "";
});

it("goes back to the view behind an overlay whose code loads late", async () => {
    window.location.hash = "#feed";
    dispose = createRoot((dispose_app) => {
        create_location_hash();
        return dispose_app;
    });
    flush();
    window.location.hash = "#invite";
    await next_task();

    const late = createRoot((dispose_overlay) => ({
        overlay: create_overlay_hash((hash) => hash === "#invite"),
        dispose_overlay,
    }));
    flush();
    expect(late.overlay.hash()).toBe("#invite");
    late.overlay.leave();
    expect(window.location.hash).toBe("#feed");
    late.dispose_overlay();
});
