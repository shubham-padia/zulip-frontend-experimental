import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {
    clean_up_feed_environment,
    press,
    render_feed,
    row,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";

beforeEach(setup_feed_environment);
afterEach(clean_up_feed_environment);

const image =
    '<div class="message_inline_image"><a href="https://example.com/cat.png" title="cat.png">' +
    '<img src="https://example.com/cat.png"></a></div>';

function select(app: RenderedApp, id: number): void {
    row(app, id).click();
    flush();
}

describe("the v key", () => {
    it("opens the lightbox on the nearest earlier image", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.messages[1]!.content = image;
        });
        await settle();
        select(app, 2);
        press("v");
        await settle();
        expect(document.querySelector(".lightbox")).not.toBeNull();
        expect(document.querySelector(".lightbox-description")!.textContent).toContain("cat.png");
        app.dispose();
    });

    it("looks at later messages when no earlier one has an image", async () => {
        const app = await render_feed();
        app.update((draft) => {
            draft.messages[2]!.content = image;
        });
        await settle();
        select(app, 1);
        press("v");
        await settle();
        expect(document.querySelector(".lightbox")).not.toBeNull();
        app.dispose();
    });

    it("does nothing without images", async () => {
        const app = await render_feed();
        select(app, 2);
        press("v");
        await settle();
        expect(document.querySelector(".lightbox")).toBeNull();
        app.dispose();
    });
});
