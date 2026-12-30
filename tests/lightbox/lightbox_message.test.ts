// @vitest-environment jsdom
import {describe, expect, it} from "vitest";

import type {LightboxMedia} from "../../src/lightbox/lightbox_media.ts";
import {
    message_of_media,
    offers_reply,
    reply_to_message_blocked_reason,
    sent_time,
    words_beside_media,
} from "../../src/lightbox/lightbox_message.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";

function media_in(fields: Partial<LightboxMedia> = {}): LightboxMedia {
    return {
        kind: "image",
        preview_src: undefined,
        preview_video_src: undefined,
        full_src: "/cat.png",
        download_url: undefined,
        embed_url: undefined,
        url: "/cat.png",
        title: "cat.png",
        message_id: undefined,
        is_in_dialog: false,
        element: document.createElement("img"),
        ...fields,
    };
}

describe("words_beside_media", () => {
    function words(content: string, fields: {is_me_message?: boolean} = {}): string {
        return words_beside_media(make_channel_message({id: 1, content, ...fields}));
    }
    const preview =
        '<div class="message_inline_image"><a href="/user_uploads/2/cat.png" title="cat.png"><img src="/t.webp"></a></div>';

    it("leaves out the media, and links to them on lines of their own", () => {
        expect(
            words(
                `<p>Look <em>here</em>:<br>\n<a href="/user_uploads/2/cat.png">cat.png</a></p>${preview}<p>Nice?</p>`,
            ),
        ).toBe("Look here: Nice?");
        expect(
            words(`<p>See <a href="/user_uploads/2/cat.png">my cat</a> sleep</p>${preview}`),
        ).toBe("See my cat sleep");
        expect(
            words('<p>Hi</p><p><a href="/user_uploads/2/a.png"><img class="inline-image"></a></p>'),
        ).toBe("Hi");
        expect(words('<p>Hi</p><div class="message_embed"><a href="/x">A page</a></div>')).toBe(
            "Hi",
        );
    });

    it("leaves out quotes and who said them", () => {
        const author =
            '<p><span class="user-mention silent" data-user-id="8">Hamlet</span> <a href="#narrow/channel/9-Denmark/topic/lunch/near/5">said in #Denmark &gt; lunch</a>:</p>';
        expect(words(`${author}<blockquote><p>Look</p>${preview}</blockquote>`)).toBe("");
        expect(
            words(`<p>So:</p>\n<blockquote><p>Look</p></blockquote>\n<p>I agree</p>${preview}`),
        ).toBe("So: I agree");
    });

    it("keeps other files", () => {
        expect(words(`<p><a href="/user_uploads/2/a.pdf">a.pdf</a></p>${preview}`)).toBe("a.pdf");
    });

    it("is empty without words", () => {
        expect(words(`<p><a href="/user_uploads/2/cat.png">cat.png</a></p>${preview}`)).toBe("");
    });
});

it("finds the message of a preview, unless it is in none", () => {
    const message = make_channel_message({id: 5});
    const state = make_app_state({messages: {5: message}});
    expect(message_of_media(media_in({message_id: 5}), state)?.id).toBe(5);
    expect(message_of_media(media_in({message_id: 6}), state)).toBe(undefined);
    expect(message_of_media(media_in(), state)).toBe(undefined);
});

it("tells the time of today's messages, and the day of others", () => {
    const timestamp = new Date(2026, 5, 10, 9, 5).getTime() / 1000;
    const message = make_channel_message({id: 1, timestamp});
    expect(sent_time(message, new Date(2026, 5, 10, 20), true)).toBe("09:05");
    expect(sent_time(message, new Date(2026, 5, 11, 8), true)).toBe("Yesterday");
    expect(sent_time(message, new Date(2026, 5, 20), true)).toBe("Jun 10");
});

it("offers a reply where the compose box can open", () => {
    const message = make_channel_message({id: 1});
    const state = make_app_state();
    const media = media_in();
    expect(offers_reply(media, message, state)).toBe(true);
    expect(offers_reply(media_in({is_in_dialog: true}), message, state)).toBe(false);
    expect(offers_reply(media, {...message, is_local_echo: true}, state)).toBe(false);
    expect(offers_reply(media, message, make_app_state({is_spectator: true}))).toBe(false);
});

it("allows a reply in a direct message conversation", () => {
    const state = make_app_state();
    const message = make_direct_message({id: 1, recipient_ids: [8, state.current_user_id]});
    expect(reply_to_message_blocked_reason(message, state)).toBeUndefined();
});
