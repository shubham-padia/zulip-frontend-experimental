import type {JSX} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {RenderedContent} from "../../src/rendered_markdown/rendered_content.tsx";
import {use_app} from "../../src/state/app_context.ts";
import {make_app_state, make_channel_message} from "../fixtures/app_state.ts";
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
    ).toBe("#76ce90");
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

it("loads uploaded images through temporary URLs", async () => {
    const app = render_message(
        '<div class="message_inline_image"><a href="/user_uploads/2/ab/photo.png"><img src="/user_uploads/thumbnail/2/ab/photo.png/840x560.webp"></a></div>',
    );
    const img = app.container.querySelector("img")!;
    expect(img.hasAttribute("src")).toBe(false);
    await settle();
    expect(app.actions.calls).toContainEqual(["get_upload_url", "/user_uploads/2/ab/photo.png"]);
    expect(img.getAttribute("src")).toBe("/temporary/user_uploads/2/ab/photo.png");
    expect(img.classList.contains("upload-image-loading")).toBe(false);
    app.dispose();
});

it("marks images whose temporary URL fails", async () => {
    const app = render_with_app(() => <FirstMessage />, {
        state: {
            ...make_app_state(),
            messages: {
                1: make_channel_message({
                    id: 1,
                    content: '<p><img src="/user_uploads/2/ab/photo.png"></p>',
                }),
            },
        },
        actions: {
            async get_upload_url() {
                await Promise.resolve();
                throw new Error("network");
            },
        },
    });
    await settle();
    expect(app.container.querySelector("img")!.classList.contains("upload-image-failed")).toBe(
        true,
    );
    app.dispose();
});

it("ignores a temporary URL that arrives after the content changed", async () => {
    const app = render_message('<p><img src="/user_uploads/2/ab/photo.png"></p>');
    const old_img = app.container.querySelector("img")!;
    app.update((state) => {
        state.messages[1]!.content = "<p>Edited</p>";
    });
    await settle();
    expect(old_img.hasAttribute("src")).toBe(false);
    app.dispose();
});

it("opens uploaded files through a temporary URL", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const app = render_message(
        '<p><a href="/user_uploads/2/ab/notes.pdf">notes</a> <a href="https://zulip.com">site</a></p>',
    );
    const [upload, external] = app.container.querySelectorAll("a");

    const upload_click = new MouseEvent("click", {bubbles: true, cancelable: true});
    upload!.dispatchEvent(upload_click);
    expect(upload_click.defaultPrevented).toBe(true);
    await settle();
    expect(open).toHaveBeenCalledWith(
        "/temporary/user_uploads/2/ab/notes.pdf",
        "_blank",
        "noopener,noreferrer",
    );

    const external_click = new MouseEvent("click", {bubbles: true, cancelable: true});
    external!.dispatchEvent(external_click);
    expect(external_click.defaultPrevented).toBe(false);
    app.dispose();
});

it("toggles spoilers", () => {
    const app = render_message(
        '<div class="spoiler-block"><div class="spoiler-header"><p>header</p></div><div class="spoiler-content" aria-hidden="true"><p>secret</p></div></div>',
    );
    app.container.querySelector(".spoiler-header")!.querySelector("p")!.click();
    expect(
        app.container.querySelector(".spoiler-content")!.classList.contains("spoiler-content-open"),
    ).toBe(true);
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
