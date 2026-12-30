import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
    clean_up_feed_environment,
    control,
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

// jsdom has no layout, so this tells where selected text shows.
function show_text_at(places: Map<string, DOMRect>): void {
    Range.prototype.getClientRects = function get_client_rects(): DOMRectList {
        const place = places.get(this.toString());
        const rects = place === undefined ? [] : [place];
        return Object.assign(rects, {item: (index: number) => rects[index] ?? null});
    };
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

    it("keeps the menu there while the message's controls slide in", async () => {
        const app = await render();
        await right_click(paragraph(app, 1));
        vi.spyOn(control(app, 1, "menu"), "getBoundingClientRect").mockReturnValue(
            new DOMRect(4, 0, 36, 30),
        );
        window.dispatchEvent(new Event("resize"));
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
        expect(await right_click(row(app, 1))).toBe(true);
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
        show_text_at(new Map());
        window.getSelection()!.selectAllChildren(paragraph(app, 1));
        expect(await right_click(paragraph(app, 2))).toBe(true);
        expect(menu()).toBeNull();
        expect(await right_click(paragraph(app, 1))).toBe(false);
        expect(menu_labels()[0]).toBe("Quote selection");
        window.getSelection()!.removeAllRanges();
        app.dispose();
    });

    it("keeps the browser's menu on selected text", async () => {
        const app = await render();
        const text = paragraph(app, 1).firstChild!;
        const link_text = paragraph(app, 1).querySelector("a")!.firstChild!;
        // "llo " is under the mouse, "li" is beside it.
        show_text_at(
            new Map([
                ["llo ", new DOMRect(30, 40, 20, 20)],
                ["li", new DOMRect(100, 40, 20, 20)],
            ]),
        );
        window.getSelection()!.setBaseAndExtent(text, 2, link_text, 2);
        expect(await right_click(paragraph(app, 1))).toBe(true);
        expect(menu()).toBeNull();
        window.getSelection()!.setBaseAndExtent(link_text, 0, link_text, 2);
        expect(await right_click(paragraph(app, 1))).toBe(false);
        expect(menu_labels()[0]).toBe("Quote selection");
        window.getSelection()!.removeAllRanges();
        app.dispose();
    });

    it("opens the menu on a Mac's Control-click, and ignores the click after it", async () => {
        const platform = vi.spyOn(navigator, "platform", "get");
        platform.mockReturnValue("MacIntel");
        const app = await render();
        const target = paragraph(app, 1);
        const init = {button: 0, ctrlKey: true, bubbles: true, cancelable: true};
        target.dispatchEvent(new MouseEvent("mousedown", init));
        expect(target.dispatchEvent(new MouseEvent("contextmenu", init))).toBe(false);
        await settle();
        const on_click = vi.fn();
        document.body.addEventListener("click", on_click);
        target.dispatchEvent(new MouseEvent("click", init));
        expect(on_click).not.toHaveBeenCalled();
        expect(menu()).not.toBeNull();
        target.dispatchEvent(new MouseEvent("click", {bubbles: true}));
        expect(on_click).toHaveBeenCalledOnce();
        document.body.removeEventListener("click", on_click);
        platform.mockRestore();
        app.dispose();
    });
});
