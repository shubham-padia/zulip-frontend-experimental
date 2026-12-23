import type {JSX} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {RenderedContent} from "../../src/rendered_markdown/rendered_content.tsx";
import {use_app} from "../../src/state/app_context.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {render_content} from "../fixtures/render_content.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
});

function FirstMessage(): JSX.Element {
    const {state} = use_app();
    return <RenderedContent message={state.messages[1]!} />;
}

async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
}

function render_message(
    content: string,
    state = make_app_state(),
): ReturnType<typeof render_with_app> {
    return render_with_app(() => <FirstMessage />, {
        state: {...state, messages: {1: make_channel_message({id: 1, content})}},
    });
}

it("shows the message content", () => {
    const app = render_message(
        '<p>Hello <span class="user-mention" data-user-id="11">@Iago</span> in <a class="stream" data-stream-id="9" href="/#narrow/channel/9-Denmark">#Denmark</a></p>',
    );
    const content = app.container.querySelector(".rendered-markdown")!;
    expect(content.textContent).toBe("Hello @Iago in #Denmark");
    expect(
        content
            .querySelector<HTMLElement>("a.stream")!
            .style.getPropertyValue("--color-channel-link"),
    ).toBe("#42c071");
    expect(content.querySelector(".user-mention-me")).not.toBeNull();
    app.dispose();
});

it("updates when the content or a mentioned user's name changes", () => {
    const app = render_message('<p><span class="user-mention" data-user-id="8">@Hamlet</span></p>');
    expect(app.container.textContent).toBe("@King Hamlet");

    app.update((state) => {
        state.users[8]!.full_name = "Prince Hamlet";
    });
    expect(app.container.textContent).toBe("@Prince Hamlet");

    app.update((state) => {
        state.messages[1]!.content = "<p>Edited</p>";
    });
    expect(app.container.textContent).toBe("Edited");
    app.dispose();
});

it("updates channel links when a channel is renamed", () => {
    const app = render_message(
        '<p><a class="stream-topic" data-stream-id="9" href="/#narrow/channel/9-Denmark/topic/lunch">#Denmark &gt; lunch</a></p>',
    );
    expect(app.container.textContent).toBe("#Denmark > lunch");
    app.update((state) => {
        state.channels[9]!.name = "Danmark";
    });
    expect(app.container.textContent).toBe("#Danmark > lunch");
    app.dispose();
});

it("shows the current names of unsubscribed and archived channels in links", () => {
    const state = make_app_state();
    state.unsubscribed_channels[20] = make_channel_info({stream_id: 20, name: "Rome"});
    const denmark = state.channels[9]!;
    denmark.is_archived = true;
    state.archived_channels[9] = denmark;
    Reflect.deleteProperty(state.channels, 9);
    const app = render_message(
        '<p><a class="stream" data-stream-id="20" href="/#narrow/channel/20-Roma">#Roma</a> <a class="stream" data-stream-id="9" href="/#narrow/channel/9-Old">#Old</a></p>',
        state,
    );
    const links = [...app.container.querySelectorAll<HTMLElement>("a.stream")];
    expect(links.map((link) => link.textContent)).toEqual(["#Rome", "#Denmark"]);
    expect(links[1]!.style.getPropertyValue("--color-channel-link")).toBe("#42c071");
    app.dispose();
});

it("highlights alert words in a message the server flags, live", () => {
    const content =
        '<p>Lunch at <a href="https://example.com/lunch">the lunch place</a>, LUNCH!</p>';
    const app = render_with_app(() => <FirstMessage />, {
        state: {
            ...make_app_state(),
            settings_data: {alert_words: ["lunch"]},
            messages: {1: make_channel_message({id: 1, content, has_alert_word: true})},
        },
    });
    const highlighted = (): string[] =>
        [...app.container.querySelectorAll(".alert-word")].map((word) => word.textContent);
    expect(highlighted()).toEqual(["Lunch", "lunch", "LUNCH"]);
    expect(app.container.querySelector("a")!.getAttribute("href")).toBe(
        "https://example.com/lunch",
    );

    app.update((state) => {
        state.settings_data["alert_words"] = ["place", "at"];
    });
    expect(highlighted()).toEqual(["at", "place"]);

    app.update((state) => {
        state.messages[1]!.has_alert_word = false;
    });
    expect(highlighted()).toEqual([]);
    app.dispose();
});

it("does not look for alert words in a message the server does not flag", () => {
    const app = render_with_app(() => <FirstMessage />, {
        state: {
            ...make_app_state(),
            settings_data: {alert_words: ["lunch"]},
            messages: {1: make_channel_message({id: 1, content: "<p>lunch</p>"})},
        },
    });
    expect(app.container.querySelector(".alert-word")).toBeNull();
    app.dispose();
});

// The server's default thumbnail formats, with the user's setting
// for animated previews.
function with_thumbnail_formats(web_animate_image_previews: string): AppState {
    const state = make_app_state();
    state.settings_data = {
        server_thumbnail_formats: [
            {
                name: "840x560-anim.webp",
                max_width: 840,
                max_height: 560,
                format: "webp",
                animated: true,
            },
            {
                name: "840x560.webp",
                max_width: 840,
                max_height: 560,
                format: "webp",
                animated: false,
            },
        ],
        user_settings: {web_animate_image_previews},
    };
    return state;
}

const animated_image =
    '<div class="message_inline_image"><a href="/user_uploads/2/ab/cat.gif"><img data-animated="true" src="/user_uploads/thumbnail/2/ab/cat.gif/840x560-anim.webp"></a></div>';

it("plays animated images while hovered", () => {
    const app = render_message(animated_image, with_thumbnail_formats("on_hover"));
    const img = app.container.querySelector("img")!;
    const preview = app.container.querySelector(".message-media-preview-image")!;
    expect(img.getAttribute("src")).toBe("/user_uploads/thumbnail/2/ab/cat.gif/840x560.webp");
    expect(preview.classList.contains("message-media-animated-still")).toBe(true);

    img.dispatchEvent(new MouseEvent("mouseenter"));
    expect(preview.classList.contains("animated-preview-hover")).toBe(true);
    expect(img.getAttribute("src")).toBe("/user_uploads/thumbnail/2/ab/cat.gif/840x560-anim.webp");

    img.dispatchEvent(new MouseEvent("mouseleave"));
    expect(preview.classList.contains("animated-preview-hover")).toBe(false);
    expect(img.getAttribute("src")).toBe("/user_uploads/thumbnail/2/ab/cat.gif/840x560.webp");
    app.dispose();
});

it("shows uploaded videos, and hides those that cannot play", () => {
    const app = render_message(
        '<div class="message_inline_image message_inline_video"><a href="/user_uploads/2/ab/clip.mp4"><video preload="metadata" src="/user_uploads/2/ab/clip.mp4" poster="/user_uploads/2/ab/clip.png"></video></a></div>',
    );
    const video = app.container.querySelector("video")!;
    expect(video.getAttribute("src")).toBe("/user_uploads/2/ab/clip.mp4");
    expect(video.getAttribute("poster")).toBe("/user_uploads/2/ab/clip.png");

    video.dispatchEvent(new Event("error"));
    expect(
        app.container
            .querySelector(".message-media-preview-video")!
            .classList.contains("video-format-unsupported"),
    ).toBe(true);
    app.dispose();
});

it("loads videos in Safari, which shows no first frame otherwise", () => {
    const load = vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
    const video = '<div class="message_inline_video"><video src="/clip.mp4"></video></div>';
    render_message(video).dispose();
    expect(load).not.toHaveBeenCalled();
    vi.stubGlobal("GestureEvent", Event);
    render_message(video).dispose();
    expect(load).toHaveBeenCalled();
    vi.unstubAllGlobals();
});

it("shows an icon in place of an image that cannot be shown", () => {
    const app = render_message(
        '<div class="message_inline_image"><a href="https://example.com/a.png"><img src="https://example.com/a.png"></a></div>',
    );
    const img = app.container.querySelector("img")!;
    expect(app.container.querySelector(".zulip-icon-image-off")).toBeNull();
    img.dispatchEvent(new Event("error"));
    img.dispatchEvent(new Event("error"));
    expect(img.nextElementSibling!.classList.contains("zulip-icon-image-off")).toBe(true);
    expect(app.container.querySelectorAll(".zulip-icon-image-off").length).toBe(1);
    app.dispose();
});

it("leaves links to uploaded files to the browser", () => {
    const app = render_message('<p><a href="/user_uploads/2/ab/page.html">page.html</a></p>');
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const link = app.container.querySelector("a")!;
    const click = new MouseEvent("click", {bubbles: true, cancelable: true});
    link.dispatchEvent(click);
    // The server sends headers that keep a file's scripts from running,
    // which a copy of the file in this app would not have.
    expect(click.defaultPrevented).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect([link.getAttribute("href"), link.target, link.rel]).toEqual([
        "/user_uploads/2/ab/page.html",
        "_blank",
        "noopener noreferrer",
    ]);
    open.mockRestore();
    app.dispose();
});

it("toggles spoilers by click, Enter or Space", () => {
    const app = render_message(
        '<div class="spoiler-block"><div class="spoiler-header"><p>header</p></div><div class="spoiler-content" aria-hidden="true"><p>secret</p></div></div>',
    );
    const header = app.container.querySelector<HTMLElement>(".spoiler-header")!;
    const is_open = (): boolean =>
        app.container.querySelector(".spoiler-content")!.classList.contains("spoiler-content-open");
    header.querySelector("p")!.click();
    expect(is_open()).toBe(true);
    // Selecting the header's text ends in a click.
    document.getSelection()?.selectAllChildren(header);
    header.querySelector("p")!.click();
    expect(is_open()).toBe(true);
    document.getSelection()?.removeAllRanges();

    for (const key of ["Enter", " "]) {
        const press = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true});
        header.dispatchEvent(press);
        expect(press.defaultPrevented).toBe(true);
    }
    expect(is_open()).toBe(true);

    // Other keys, and keys on other elements, do nothing.
    const tab = new KeyboardEvent("keydown", {key: "Tab", bubbles: true, cancelable: true});
    header.dispatchEvent(tab);
    const enter_on_text = new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
    });
    header.querySelector("p")!.dispatchEvent(enter_on_text);
    expect(tab.defaultPrevented || enter_on_text.defaultPrevented).toBe(false);
    expect(is_open()).toBe(true);
    app.dispose();
});

it("ignores clicks on text", () => {
    const app = render_message("<p>plain</p>");
    const text = app.container.querySelector("p")!.firstChild!;
    const click = new MouseEvent("click", {bubbles: true, cancelable: true});
    text.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
    app.dispose();
});

it("animates images as the user's setting says, live", async () => {
    const app = render_message(animated_image, with_thumbnail_formats("always"));
    await settle();
    const img = (): HTMLImageElement => app.container.querySelector("img")!;
    expect(img().getAttribute("src")).toBe(
        "/user_uploads/thumbnail/2/ab/cat.gif/840x560-anim.webp",
    );
    expect(app.container.querySelector(".message-media-animated-still")).toBeNull();

    app.update((state) => {
        state.settings_data = with_thumbnail_formats("never").settings_data;
    });
    await settle();
    expect(img().getAttribute("src")).toBe("/user_uploads/thumbnail/2/ab/cat.gif/840x560.webp");
    expect(app.container.querySelector(".message-media-animated-still")).not.toBeNull();
    // Only the image viewer plays it.
    img().dispatchEvent(new MouseEvent("mouseenter"));
    await settle();
    expect(img().getAttribute("src")).toBe("/user_uploads/thumbnail/2/ab/cat.gif/840x560.webp");
    app.dispose();
});

describe("an image the server refuses", () => {
    const preview =
        '<div class="message_inline_image"><a href="https://example.com/a.png"><img src="https://example.com/a.png"></a></div>';

    it("offers someone who is not logged in to log in", () => {
        const log_in = vi.fn();
        const app = render_content(preview, {
            state: {...make_app_state(), is_spectator: true},
            actions: {log_in},
        });
        app.container.querySelector("img")!.dispatchEvent(new Event("error"));
        const button = app.container.querySelector<HTMLButtonElement>(".login-to-view-image")!;
        expect(button.textContent).toBe("Log in to view image");
        expect(app.container.querySelector("img")).toBeNull();
        button.click();
        expect(log_in).toHaveBeenCalledOnce();
        app.dispose();
    });

    it("stays for a user", () => {
        const app = render_content(preview);
        app.container.querySelector("img")!.dispatchEvent(new Event("error"));
        expect(app.container.querySelector("img")).not.toBeNull();
        app.dispose();
    });
});
