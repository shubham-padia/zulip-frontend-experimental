import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {MessageFeed} from "../../src/message_feed/message_feed.tsx";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover} from "../../src/popovers/popover_state.ts";
import {
    clean_up_feed_environment,
    make_state,
    narrow,
    press,
    row,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

beforeEach(setup_feed_environment);
afterEach(() => {
    close_popover();
    flush();
    clean_up_feed_environment();
});

function card(): HTMLElement | null {
    return document.querySelector<HTMLElement>(".user-card");
}

describe("the u keyboard shortcut", () => {
    it("toggles the selected message's sender's card, as the web app", async () => {
        const app = render_with_app(
            () => (
                <>
                    <MessageFeed narrow={narrow} />
                    <PopoverLayer />
                </>
            ),
            {state: make_state()},
        );
        await settle();
        row(app, 1).click();
        flush();
        press("u");
        expect(card()!.getAttribute("aria-label")).toBe("King Hamlet");
        // The sender's card has the selected message's shortcuts.
        expect(
            [...card()!.querySelectorAll<HTMLElement>("[data-tooltip-hotkey]")].map(
                (item) => item.dataset["tooltipHotkey"],
            ),
        ).toEqual(["Shift R", "@"]);
        const first = card()!.querySelector<HTMLElement>(".popover-menu-item")!;
        expect(document.activeElement).toBe(first);
        press("ArrowDown", {}, first);
        expect(document.activeElement).not.toBe(first);
        press("u", {}, document.activeElement!);
        expect(card()).toBeNull();

        row(app, 2).click();
        flush();
        press("u");
        expect(card()!.getAttribute("aria-label")).toBe("Iago");
        app.dispose();
    });
});
