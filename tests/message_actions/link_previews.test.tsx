import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {
    can_toggle_link_previews,
    has_link_preview,
} from "../../src/message_actions/link_previews.ts";
import {make_app_state, make_channel_message} from "../fixtures/app_state.ts";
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

beforeEach(setup_feed_environment);
afterEach(clean_up_feed_environment);

const embed =
    '<p><a href="https://example.com">https://example.com</a></p>' +
    '<div class="message_embed"><div class="data-container">' +
    '<div class="message_embed_title">Example</div></div></div>';

describe("has_link_preview", () => {
    it("finds link and video previews, but not image previews", () => {
        expect(has_link_preview(embed)).toBe(true);
        expect(has_link_preview('<div class="youtube-video message_inline_image"></div>')).toBe(
            true,
        );
        expect(has_link_preview('<div class="vimeo-video"></div>')).toBe(true);
        expect(has_link_preview('<div class="message_inline_image"><img src="/x.png"></div>')).toBe(
            false,
        );
        expect(has_link_preview("<p>Hello</p>")).toBe(false);
    });
});

describe("can_toggle_link_previews", () => {
    it("needs a preview, a sent message and feature level 510", () => {
        const state = make_app_state();
        const message = make_channel_message({id: 1, content: embed});
        expect(can_toggle_link_previews(state, message)).toBe(true);
        expect(can_toggle_link_previews(state, {...message, is_local_echo: true})).toBe(false);
        expect(can_toggle_link_previews(state, {...message, is_collapsed: true})).toBe(false);
        expect(can_toggle_link_previews(state, {...message, content: "<p>Hi</p>"})).toBe(false);
        state.realm.zulip_feature_level = 509;
        expect(can_toggle_link_previews(state, message)).toBe(false);
    });
});

describe("hiding link previews in the feed", () => {
    it("is offered for a message with a preview, and Shift+L toggles it", async () => {
        const app = await render_feed();
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels()).not.toContain("Hide link previews");
        press("Escape", {}, document.activeElement ?? document.body);
        app.update((draft) => {
            draft.messages[1]!.content = embed;
        });
        control(app, 1, "menu").click();
        await settle();
        const item = [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find(
            (element) => element.textContent.includes("Hide link previews"),
        )!;
        item.click();
        await settle();
        expect(app.actions.calls).toContainEqual(["toggle_hide_link_previews", 1]);
        app.update((draft) => {
            draft.messages[1]!.hide_link_previews = true;
        });
        expect(
            row(app, 1)
                .querySelector(".message-body")!
                .classList.contains("message-hide-link-previews"),
        ).toBe(true);
        control(app, 1, "menu").click();
        await settle();
        expect(menu_labels()).toContain("Show link previews");
        press("Escape", {}, document.activeElement ?? document.body);
        press("L", {shiftKey: true});
        await settle();
        expect(
            app.actions.calls.filter((call) => call[0] === "toggle_hide_link_previews"),
        ).toHaveLength(2);
        app.dispose();
    });
});
