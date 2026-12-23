import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {
    clean_up_feed_environment,
    menu,
    menu_labels,
    menu_message_id,
    render_feed,
    row,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";

beforeEach(setup_feed_environment);
afterEach(clean_up_feed_environment);

async function render(setting = true): Promise<RenderedApp> {
    const app = await render_feed();
    app.update((draft) => {
        draft.user_settings.web_right_click_opens_message_actions_menu = setting;
        draft.messages[1]!.content = '<p>Hello <a href="#x">link</a></p>';
    });
    return app;
}

// Returns whether the browser's menu opens.
async function right_click(target: Element): Promise<boolean> {
    const init = {
        button: 2,
        clientX: 40,
        clientY: 50,
        bubbles: true,
        cancelable: true,
    };
    target.dispatchEvent(new MouseEvent("mousedown", init));
    const opens = target.dispatchEvent(new MouseEvent("contextmenu", init));
    await settle();
    return opens;
}

const paragraph = (app: RenderedApp, id: number): Element =>
    row(app, id).querySelector(":scope .message-content p")!;

describe("right-click on a message", () => {
    it("opens the message's menu at the mouse", async () => {
        const app = await render();
        expect(await right_click(paragraph(app, 1))).toBe(false);
        expect(menu_message_id()).toBe("1");
        expect([menu()!.style.left, menu()!.style.top]).toEqual(["40px", "56px"]);
        app.dispose();
    });

    it("leaves the browser's menu without the setting", async () => {
        const app = await render(false);
        expect(await right_click(paragraph(app, 1))).toBe(true);
        expect(menu()).toBeNull();
        app.dispose();
    });

    it("leaves the browser's menu on links and outside the content", async () => {
        const app = await render();
        expect(await right_click(paragraph(app, 1).querySelector("a")!)).toBe(true);
        expect(await right_click(row(app, 1).querySelector(".message-sender-name")!)).toBe(true);
        expect(menu()).toBeNull();
        app.dispose();
    });

    it("leaves the browser's menu when it opens from the keyboard", async () => {
        const app = await render();
        const event = new MouseEvent("contextmenu", {bubbles: true, cancelable: true});
        expect(paragraph(app, 1).dispatchEvent(event)).toBe(true);
        await settle();
        expect(menu()).toBeNull();
        app.dispose();
    });

    it("quotes the selection when beside it, and keeps the browser's menu for others", async () => {
        const app = await render();
        // jsdom has no layout, so no selected text is under the mouse.
        Range.prototype.getClientRects = (): DOMRectList => {
            const rects: DOMRect[] = [];
            return Object.assign(rects, {item: (index: number) => rects[index] ?? null});
        };
        window.getSelection()!.selectAllChildren(paragraph(app, 1));
        expect(await right_click(paragraph(app, 2))).toBe(true);
        expect(menu()).toBeNull();
        expect(await right_click(paragraph(app, 1))).toBe(false);
        expect(menu_labels()[0]).toBe("Quote selection");
        window.getSelection()!.removeAllRanges();
        app.dispose();
    });
});
