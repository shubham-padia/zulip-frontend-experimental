// @vitest-environment jsdom

import {afterEach, describe, expect, it} from "vitest";

import {collect_feed_media} from "../../src/lightbox/feed_media.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";

afterEach(() => {
    document.body.replaceChildren();
});

const image = (name: string): string =>
    `<div class="message_inline_image"><a href="/user_uploads/2/a/${name}"><img src="/user_uploads/thumbnail/2/a/${name}/840x560.webp"></a></div>`;

function state_with(contents: Record<number, string>, muted_user_ids = {}): AppState {
    return make_app_state({
        muted_user_ids,
        messages: Object.fromEntries(
            Object.entries(contents).map(([id, content]) => [
                id,
                make_channel_message({id: Number(id), sender_id: 8, content}),
            ]),
        ),
    });
}

describe("collect_feed_media", () => {
    it("finds the media of messages that the feed has not drawn", () => {
        const state = state_with({
            1: image("one.png") + image("two.png"),
            2: "<p>No image</p>",
            3: image("three.png"),
        });
        const media = collect_feed_media([1, 2, 3, 4], state);
        expect(media.keys().toArray()).toEqual([1, 3]);
        expect(media.get(1)).toHaveLength(2);
        const [three] = media.get(3)!;
        expect(three!.closest("a")!.getAttribute("href")).toBe("/user_uploads/2/a/three.png");
        // The lightbox names its sender by this.
        expect(three!.closest<HTMLElement>("[data-message-id]")!.dataset["messageId"]).toBe("3");
        // The browser loads nothing for them until they show.
        expect(three!.ownerDocument).not.toBe(document);
    });

    it("takes what the feed shows of a message that it has drawn", () => {
        const state = state_with({1: image("one.png")});
        const feed = document.createElement("div");
        feed.className = "message-feed-list";
        feed.innerHTML =
            '<div class="message-row" data-message-id="1"><div class="message-media-preview-image"><img></div></div>';
        document.body.append(feed);
        expect(collect_feed_media([1], state).get(1)).toEqual([feed.querySelector("img")]);
    });

    it("leaves out what a muted user sent", () => {
        const state = state_with({1: image("one.png")}, {8: true});
        expect(collect_feed_media([1], state).size).toBe(0);
    });
});
