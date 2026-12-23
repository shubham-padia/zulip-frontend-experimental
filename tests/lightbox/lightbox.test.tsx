import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";
import {render_content} from "../fixtures/render_content.tsx";

// jsdom has no modal dialogs; these behave as browsers do for the
// lightbox's use.
beforeEach(() => {
    loading_images.length = 0;
    vi.stubGlobal(
        "Image",
        class extends Image {
            constructor() {
                super();
                loading_images.push(this);
            }
        },
    );
    Object.defineProperties(HTMLDialogElement.prototype, {
        showModal: {
            configurable: true,
            value(this: HTMLDialogElement) {
                this.setAttribute("open", "");
            },
        },
        close: {
            configurable: true,
            value(this: HTMLDialogElement) {
                this.removeAttribute("open");
                this.dispatchEvent(new Event("close"));
            },
        },
    });
});

afterEach(() => {
    Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
    Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

// The images that load before they show, as jsdom loads none.
const loading_images: HTMLImageElement[] = [];

async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
}

const GALLERY = [
    '<div class="message_inline_image"><a href="/user_uploads/2/ab/one.png" title="one.png"><img src="/user_uploads/thumbnail/2/ab/one.png/840x560.webp"></a></div>',
    '<div class="message_inline_image"><a href="/user_uploads/2/ab/two.png" title="two.png"><img src="/user_uploads/thumbnail/2/ab/two.png/840x560.webp"></a></div>',
    '<div class="youtube-video message_inline_image"><a data-id="dQw4w9WgXcQ" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"><img src="https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg"></a></div>',
].join("");

function lightbox(): HTMLDialogElement {
    return document.querySelector("dialog.lightbox")!;
}

function key(name: string): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key: name, bubbles: true, cancelable: true});
    lightbox().dispatchEvent(event);
    flush();
    return event;
}

async function open_gallery(): Promise<ReturnType<typeof render_content>> {
    const app = render_content(GALLERY, {
        state: make_app_state(),
        message: {sender_id: 8, sender_full_name: "Hamlet"},
    });
    // The feed marks each message's row with its id.
    app.container.firstElementChild!.setAttribute("data-message-id", "1");
    await settle();
    const click = new MouseEvent("click", {bubbles: true, cancelable: true});
    app.container.querySelector("img")!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    await settle();
    return app;
}

it("opens an uploaded image, then its original, with the sender's name", async () => {
    const app = await open_gallery();
    expect(lightbox().open).toBe(true);
    expect(lightbox().querySelector(".lightbox-title")!.textContent).toBe("one.png");
    expect(
        lightbox().querySelector<HTMLElement>(".lightbox-title")!.dataset["tooltipNote"],
    ).toBeUndefined();
    expect(lightbox().querySelector(".lightbox-sender")!.textContent).toBe("Shared by King Hamlet");
    // The preview shows until the original has loaded.
    const src = (): string | null =>
        lightbox().querySelector(".lightbox-image")!.getAttribute("src");
    expect(src()).toBe("/user_uploads/thumbnail/2/ab/one.png/840x560.webp");
    expect(loading_images.map((image) => image.getAttribute("src"))).toEqual([
        "/user_uploads/2/ab/one.png",
    ]);
    loading_images[0]!.dispatchEvent(new Event("load"));
    flush();
    expect(src()).toBe("/user_uploads/2/ab/one.png");
    expect(lightbox().querySelectorAll(".lightbox-media-list-item")).toHaveLength(3);
    app.dispose();
});

it("moves between media with the arrows, keys and the media list", async () => {
    const app = await open_gallery();
    const prev = lightbox().querySelector<HTMLButtonElement>(".lightbox-arrow-prev")!;
    const next = lightbox().querySelector<HTMLButtonElement>(".lightbox-arrow-next")!;
    expect(prev.disabled).toBe(true);

    next.click();
    await settle();
    expect(lightbox().querySelector(".lightbox-title")!.textContent).toBe("two.png");

    key("ArrowRight");
    expect(next.disabled).toBe(true);
    const player = lightbox().querySelector("iframe")!;
    expect(player.getAttribute("src")).toBe("https://www.youtube.com/embed/dQw4w9WgXcQ");
    expect(player.getAttribute("sandbox")).toContain("allow-scripts");
    // Players have nothing to zoom or download.
    expect(lightbox().querySelector(".lightbox-zoom-in")).toBeNull();
    expect(lightbox().querySelector(".lightbox-download")).toBeNull();

    key("ArrowLeft");
    lightbox().querySelector<HTMLButtonElement>(".lightbox-media-list-item")!.click();
    await settle();
    expect(lightbox().querySelector(".lightbox-title")!.textContent).toBe("one.png");
    expect(
        lightbox().querySelector(".lightbox-media-list-item")!.getAttribute("aria-current"),
    ).toBe("true");
    app.dispose();
});

it("zooms images by buttons and keys", async () => {
    const app = await open_gallery();
    const image = (): HTMLElement => lightbox().querySelector(".lightbox-image")!;
    const zoom_in = lightbox().querySelector<HTMLButtonElement>(".lightbox-zoom-in")!;
    const reset = lightbox().querySelector<HTMLButtonElement>(".lightbox-zoom-reset")!;
    expect(reset.disabled).toBe(true);

    zoom_in.click();
    flush();
    zoom_in.click();
    flush();
    expect(image().style.transform).toContain("scale(2");
    expect(reset.disabled).toBe(false);

    key("-");
    key("z");
    expect(image().style.transform).toContain("scale(1)");

    const zoom_out = lightbox().querySelector<HTMLButtonElement>(".lightbox-zoom-out")!;
    for (let step = 0; step < 10; step += 1) {
        key("-");
    }
    expect(image().style.transform).toContain("scale(0.0625)");
    expect(zoom_out.disabled).toBe(true);
    for (let step = 0; step < 30; step += 1) {
        key("+");
    }
    expect(image().style.transform).toContain("scale(64)");
    expect(zoom_in.disabled).toBe(true);
    reset.click();
    flush();
    expect(image().style.transform).toContain("scale(1)");

    // Keys the lightbox does not use go on to the app.
    expect(key("x").defaultPrevented).toBe(false);
    app.dispose();
});

it("opens and downloads originals from the server", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const link_click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockReturnValue();
    const app = await open_gallery();
    lightbox().querySelector<HTMLButtonElement>(".lightbox-open")!.click();
    await settle();
    expect(open).toHaveBeenCalledWith(
        "/user_uploads/2/ab/one.png",
        "_blank",
        "noopener,noreferrer",
    );

    lightbox().querySelector<HTMLButtonElement>(".lightbox-download")!.click();
    await settle();
    const link = link_click.mock.contexts[0];
    expect(link instanceof HTMLAnchorElement && [link.pathname, link.download]).toEqual([
        "/user_uploads/download/2/ab/one.png",
        "one.png",
    ]);

    key("ArrowRight");
    key("ArrowRight");
    lightbox().querySelector<HTMLButtonElement>(".lightbox-open")!.click();
    expect(open).toHaveBeenLastCalledWith(
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        "_blank",
        "noopener,noreferrer",
    );
    app.dispose();
});

it("closes with the close button, V, or a click outside the media", async () => {
    const app = await open_gallery();
    lightbox().querySelector<HTMLButtonElement>(".lightbox-close")!.click();
    await settle();
    expect(document.querySelector("dialog.lightbox")).toBeNull();

    app.container.querySelector("img")!.click();
    await settle();
    key("v");
    await settle();
    expect(document.querySelector("dialog.lightbox")).toBeNull();

    app.container.querySelector("img")!.click();
    await settle();
    lightbox()
        .querySelector(".lightbox-image")!
        .dispatchEvent(new MouseEvent("click", {bubbles: true}));
    await settle();
    expect(document.querySelector("dialog.lightbox")).not.toBeNull();
    lightbox()
        .querySelector(".lightbox-stage")!
        .dispatchEvent(new MouseEvent("click", {bubbles: true}));
    await settle();
    expect(document.querySelector("dialog.lightbox")).toBeNull();
    app.dispose();
});

it("closes when the user goes to another view", async () => {
    const app = await open_gallery();
    window.history.replaceState(null, "", "#recent");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await settle();
    expect(lightbox()).toBeNull();
    app.dispose();
});

it("plays uploaded videos", async () => {
    const app = render_content(
        '<div class="message_inline_image message_inline_video"><a href="/user_uploads/2/ab/clip.mp4"><video src="/user_uploads/2/ab/clip.mp4"></video></a></div>',
        {state: make_app_state({users: {8: make_user({user_id: 8, full_name: "Hamlet"})}})},
    );
    await settle();
    app.container.querySelector("video")!.click();
    await settle();
    expect(lightbox().querySelector(".lightbox-sender")).toBeNull();
    expect(lightbox().querySelector("video.lightbox-video")!.getAttribute("src")).toBe(
        "/user_uploads/2/ab/clip.mp4",
    );
    app.dispose();
});

it("says when a video, or an image without a preview, could not be loaded", async () => {
    const app = render_content(
        '<div class="message_inline_image message_inline_video"><a href="/user_uploads/2/ab/clip.mp4"><video src="/user_uploads/2/ab/clip.mp4"></video></a></div>' +
            '<div class="message_inline_image"><a href="/user_uploads/2/ab/one.png"><img class="image-loading-placeholder" src="/static/images/loading/loader-white.svg"></a></div>' +
            '<div class="message_inline_image"><a href="/user_uploads/2/ab/two.png"><img src="/user_uploads/thumbnail/2/ab/two.png/840x560.webp"></a></div>',
    );
    const notice = (): string | undefined =>
        lightbox().querySelector(".toast-text")?.textContent ?? undefined;
    await settle();
    app.container.querySelector("video")!.click();
    await settle();
    expect(notice()).toBeUndefined();
    lightbox().querySelector("video.lightbox-video")!.dispatchEvent(new Event("error"));
    flush();
    expect(notice()).toBe("Could not fetch clip.mp4.");

    key("ArrowRight");
    expect(notice()).toBeUndefined();
    expect(lightbox().querySelector(".lightbox-spinner")).not.toBeNull();
    loading_images.at(-1)!.dispatchEvent(new Event("error"));
    flush();
    expect(notice()).toBe("Could not fetch one.png.");
    expect(lightbox().querySelector(".lightbox-spinner")).toBeNull();

    // This one has a preview, which stays.
    key("ArrowRight");
    loading_images.at(-1)!.dispatchEvent(new Event("error"));
    flush();
    expect(notice()).toBeUndefined();
    expect(lightbox().querySelector(".lightbox-image")).not.toBeNull();
    app.dispose();
});

it("shows a video's first frame in the list of media", async () => {
    const video = (name: string): string =>
        `<div class="message_inline_image message_inline_video"><a href="/user_uploads/2/ab/${name}"><video src="/user_uploads/2/ab/${name}"></video></a></div>`;
    const app = render_content(video("one.mp4") + video("two.mp4"));
    await settle();
    app.container.querySelector("video")!.click();
    await settle();
    const frames = lightbox().querySelectorAll("video.lightbox-media-list-image");
    expect([...frames].map((frame) => frame.getAttribute("src"))).toEqual([
        "/user_uploads/2/ab/one.mp4",
        "/user_uploads/2/ab/two.mp4",
    ]);
    app.dispose();
});
