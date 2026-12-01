import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {report_resize} from "../fixtures/fake_layout.ts";
import {
    clean_up_feed_environment,
    control,
    menu_labels,
    press,
    render_feed,
    row,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";

beforeEach(setup_feed_environment);
afterEach(clean_up_feed_environment);

function toggle(app: RenderedApp, id: number): HTMLButtonElement | null {
    return row(app, id).querySelector<HTMLButtonElement>(".message-length-toggle");
}

// Makes the message's content taller than the cutoff.
async function grow(app: RenderedApp, id: number): Promise<void> {
    report_resize(row(app, id).querySelector(".message-length-inner")!, 2000);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    flush();
}

function collapse_live(app: RenderedApp, id: number, collapsed: boolean): void {
    app.update((draft) => {
        draft.messages[id]!.is_collapsed = collapsed;
    });
}

describe("condensed messages", () => {
    it("cuts off a long message, with Show more and Show less", async () => {
        const app = await render_feed();
        expect(toggle(app, 1)).toBeNull();
        await grow(app, 1);
        const clip = row(app, 1).querySelector(".message-length-clip")!;
        expect(clip.classList.contains("message-length-condensed")).toBe(true);
        expect(toggle(app, 1)!.textContent).toBe("Show more");
        expect(toggle(app, 1)!.getAttribute("aria-expanded")).toBe("false");
        toggle(app, 1)!.click();
        flush();
        expect(clip.classList.contains("message-length-condensed")).toBe(false);
        expect(toggle(app, 1)!.textContent).toBe("Show less");
        expect(toggle(app, 1)!.getAttribute("aria-expanded")).toBe("true");
        // The click selects the message, for the keys.
        press("-");
        await settle();
        expect(app.actions.calls).toContainEqual(["set_collapsed", 1, true]);
        toggle(app, 1)!.click();
        flush();
        expect(clip.classList.contains("message-length-condensed")).toBe(true);
        app.dispose();
    });
});

describe("collapsed messages", () => {
    it("shows a bar in place of the content, live from the flag", async () => {
        const app = await render_feed();
        collapse_live(app, 1, true);
        expect(row(app, 1).querySelector(".message-content")).toBeNull();
        const bar = row(app, 1).querySelector<HTMLButtonElement>(".message-collapsed-bar")!;
        expect(bar.textContent).toBe("Show more");
        bar.click();
        await settle();
        expect(app.actions.calls).toContainEqual(["set_collapsed", 1, false]);
        collapse_live(app, 1, false);
        expect(row(app, 1).querySelector(".message-collapsed-bar")).toBeNull();
        expect(row(app, 1).querySelector(".message-content")!.textContent).toBe("Hi");
        app.dispose();
    });

    it("collapses and expands the selected message with -", async () => {
        const app = await render_feed();
        press("-");
        await settle();
        expect(app.actions.calls).toContainEqual(["set_collapsed", 2, true]);
        collapse_live(app, 2, true);
        press("-");
        await settle();
        expect(app.actions.calls).toContainEqual(["set_collapsed", 2, false]);
        app.dispose();
    });

    it("leaves - alone for a /me message", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.messages[2]!.is_me_message = true;
            draft.messages[2]!.content = "<p>/me waves</p>";
        });
        press("-");
        await settle();
        expect(app.actions.calls.some((call) => call[0] === "set_collapsed")).toBe(false);
        app.dispose();
    });

    it("offers to collapse or expand in the message actions menu", async () => {
        const app = await render_feed();
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels()).toContain("Collapse message");
        document.querySelector<HTMLButtonElement>(".message-menu-collapse")!.click();
        await settle();
        expect(app.actions.calls).toContainEqual(["set_collapsed", 1, true]);
        collapse_live(app, 1, true);
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels()).toContain("Expand message");
        document.querySelector<HTMLButtonElement>(".message-menu-expand")!.click();
        await settle();
        expect(app.actions.calls).toContainEqual(["set_collapsed", 1, false]);
        app.dispose();
    });

    it("offers to expand a condensed message", async () => {
        const app = await render_feed();
        await grow(app, 1);
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels()).toContain("Expand message");
        document.querySelector<HTMLButtonElement>(".message-menu-expand")!.click();
        flush();
        expect(toggle(app, 1)!.textContent).toBe("Show less");
        app.dispose();
    });
});
