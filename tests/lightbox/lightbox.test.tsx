import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import type {ComposeRequest} from "../../src/compose/compose_state.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import * as popover_sheet from "../../src/popovers/popover_sheet.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import {render_content} from "../fixtures/render_content.tsx";

// jsdom has no modal dialogs; these behave as browsers do for the
// lightbox's use.
beforeEach(() => {
    stub_popover_api();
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
    "<p>Two views of the harbor</p>",
    '<div class="message_inline_image"><a href="/user_uploads/2/ab/one.png" title="one.png"><img src="/user_uploads/thumbnail/2/ab/one.png/840x560.webp"></a></div>',
    '<div class="message_inline_image"><a href="/user_uploads/2/ab/two.png" title="two.png"><img src="/user_uploads/thumbnail/2/ab/two.png/840x560.webp"></a></div>',
    '<div class="youtube-video message_inline_image"><a data-id="dQw4w9WgXcQ" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"><img src="https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg"></a></div>',
].join("");

function lightbox(): HTMLDialogElement {
    return document.querySelector("dialog.lightbox")!;
}

function text_of(selector: string): string | undefined {
    return lightbox().querySelector(selector)?.textContent ?? undefined;
}

function file_shown(): string | undefined {
    return text_of(".lightbox-file");
}

function button(name: string): HTMLButtonElement {
    return lightbox().querySelector(`button[aria-label="${CSS.escape(name)}"]`)!;
}

function menu_labels(): string[] {
    return [...document.querySelectorAll(".lightbox-more-menu .popover-menu-item")].map(
        (item) => item.textContent,
    );
}

async function choose_in_menu(label: string): Promise<void> {
    button("More").click();
    await settle();
    [...document.querySelectorAll<HTMLButtonElement>(".lightbox-more-menu .popover-menu-item")]
        .find((item) => item.textContent === label)!
        .click();
    await settle();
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
    app.container.setAttribute("data-message-id", "1");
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
    expect(file_shown()).toBe("one.png");
    expect(
        lightbox().querySelector<HTMLElement>(".lightbox-file")!.dataset["tooltipNote"],
    ).toBeUndefined();
    expect(text_of(".lightbox-name")).toBe("King Hamlet");
    expect(text_of(".lightbox-words")).toBe("Two views of the harbor");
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
    expect(text_of(".lightbox-position")).toBe("1 of 3");
    app.dispose();
});

it("moves between media with the arrows and keys", async () => {
    const app = await open_gallery();
    const prev = lightbox().querySelector<HTMLButtonElement>(".lightbox-arrow-prev")!;
    const next = lightbox().querySelector<HTMLButtonElement>(".lightbox-arrow-next")!;
    expect(prev.disabled).toBe(true);

    next.click();
    await settle();
    expect(file_shown()).toBe("two.png");

    key("ArrowRight");
    expect(next.disabled).toBe(true);
    const player = lightbox().querySelector("iframe")!;
    expect(player.getAttribute("src")).toBe("https://www.youtube.com/embed/dQw4w9WgXcQ");
    expect(player.getAttribute("sandbox")).toContain("allow-scripts");
    // Players have nothing to zoom or download.
    expect(lightbox().querySelector(".lightbox-zoom-in")).toBeNull();
    expect(lightbox().querySelector(".lightbox-download")).toBeNull();

    key("ArrowLeft");
    prev.click();
    await settle();
    expect(file_shown()).toBe("one.png");
    expect(text_of(".lightbox-position")).toBe("1 of 3");
    expect([...lightbox().querySelectorAll(".lightbox-dot")].map((dot) => dot.className)).toEqual([
        "lightbox-dot lightbox-dot-current",
        "lightbox-dot",
        "lightbox-dot",
    ]);
    app.dispose();
});

it("zooms images by buttons, keys and the menu", async () => {
    const app = await open_gallery();
    const image = (): HTMLElement => lightbox().querySelector(".lightbox-image")!;
    // Only a zoomed image has more to do with its zoom.
    expect(button("Zoom out")).toBeNull();
    button("More").click();
    await settle();
    expect(menu_labels()).toEqual(["Open"]);
    // The keys are the menu's while it is open.
    key("+");
    key("ArrowRight");
    expect(image().style.transform).toContain("scale(1)");
    expect(file_shown()).toBe("one.png");
    button("More").click();
    await settle();
    expect(menu_labels()).toEqual([]);

    button("Zoom in").click();
    flush();
    button("Zoom in").click();
    flush();
    expect(image().style.transform).toContain("scale(2");
    button("Zoom out").click();
    flush();
    // The button goes, but the focus stays in the lightbox.
    button("Zoom out").focus();
    button("Zoom out").click();
    flush();
    expect(image().style.transform).toContain("scale(1)");
    expect(document.activeElement).toBe(button("Close"));

    for (let step = 0; step < 10; step += 1) {
        key("-");
    }
    expect(image().style.transform).toContain("scale(0.0625)");
    expect(button("Zoom out").disabled).toBe(true);
    for (let step = 0; step < 30; step += 1) {
        key("+");
    }
    expect(image().style.transform).toContain("scale(64)");
    expect(button("Zoom in").disabled).toBe(true);
    await choose_in_menu("Reset zoom");
    expect(image().style.transform).toContain("scale(1)");

    // Keys the lightbox does not use go on to the app.
    expect(key("x").defaultPrevented).toBe(false);
    app.dispose();
});

it("has the zoom buttons in the menu on a phone", async () => {
    vi.spyOn(popover_sheet, "is_sheet_mode").mockReturnValue(true);
    const app = await open_gallery();
    const transform = (): string =>
        lightbox().querySelector<HTMLElement>(".lightbox-image")!.style.transform;
    await choose_in_menu("Zoom in");
    expect(transform()).toContain("scale(1.4");
    await choose_in_menu("Zoom out");
    expect(transform()).toContain("scale(1)");
    app.dispose();
});

it("does not close when a press beside the image closes the menu", async () => {
    const app = await open_gallery();
    button("More").click();
    await settle();
    const stage = lightbox().querySelector(".lightbox-stage")!;
    const press = async (): Promise<void> => {
        stage.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        stage.dispatchEvent(new PointerEvent("pointerup", {bubbles: true}));
        stage.dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true}));
        await settle();
    };
    await press();
    expect(menu_labels()).toEqual([]);
    expect(lightbox()).not.toBeNull();
    await press();
    expect(lightbox()).toBeNull();
    app.dispose();
});

it("shows the position in numbers instead of dots among many", async () => {
    const image = (name: string): string =>
        `<div class="message_inline_image"><a href="/user_uploads/2/ab/${name}" title="${name}"><img src="/user_uploads/thumbnail/2/ab/${name}/840x560.webp"></a></div>`;
    const app = render_content([..."abcdefghi"].map((name) => image(`${name}.png`)).join(""));
    await settle();
    app.container.querySelector("img")!.click();
    await settle();
    expect(lightbox().querySelector(".lightbox-dot")).toBeNull();
    expect(text_of(".lightbox-pager-position")).toBe("1 of 9");
    // Outside a message, only the file has a name.
    expect(text_of(".lightbox-name")).toBe("a.png");
    expect(button("Reply")).toBeNull();
    app.dispose();
});

it("still knows the message after an edit draws its content again", async () => {
    const app = await open_gallery();
    app.update((draft) => {
        draft.messages[1]!.content = `<p>Edited</p>\n${GALLERY}`;
    });
    key("ArrowRight");
    expect(text_of(".lightbox-name")).toBe("King Hamlet");
    expect(text_of(".lightbox-words")).toBe("Edited Two views of the harbor");
    expect(button("Reply")).not.toBeNull();
    app.dispose();
});

it("replies to the message in its conversation", async () => {
    const app = await open_gallery();
    const requests: ComposeRequest[] = [];
    const compose = compose_controller(app.state);
    vi.spyOn(compose, "request").mockImplementation((request) => {
        // The compose box can take the focus.
        expect(lightbox().open).toBe(false);
        requests.push(request);
        return true;
    });
    button("Reply").click();
    await settle();
    expect(lightbox()).toBeNull();
    expect(requests).toEqual([
        {
            kind: "start",
            options: {
                message_type: "channel",
                trigger: "message_reply",
                channel_id: 9,
                topic: "lunch",
            },
        },
    ]);
    app.dispose();
});

it("says why the user may not reply", async () => {
    const app = await open_gallery();
    app.update((draft) => {
        draft.channels[9]!.is_archived = true;
    });
    const reply = button("Reply");
    expect(reply.getAttribute("aria-disabled")).toBe("true");
    expect(reply.dataset["tooltip"]).toBe("You do not have permission to post in this channel.");
    reply.click();
    await settle();
    expect(lightbox()).not.toBeNull();
    app.dispose();
});

it("opens and downloads originals from the server", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const link_click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockReturnValue();
    const app = await open_gallery();
    await choose_in_menu("Open");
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
    await choose_in_menu("Open");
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
    expect(text_of(".lightbox-name")).toBe("clip.mp4");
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
    const notice = (): string | undefined => text_of(".lightbox-failure-title");
    await settle();
    app.container.querySelector("video")!.click();
    await settle();
    expect(notice()).toBeUndefined();
    lightbox().querySelector("video.lightbox-video")!.dispatchEvent(new Event("error"));
    flush();
    expect(notice()).toBe("This video didn't load");
    // Another program may play it.
    expect(button("Download").disabled).toBe(false);
    lightbox().querySelector<HTMLButtonElement>(".lightbox-retry")!.click();
    flush();
    expect(notice()).toBeUndefined();
    expect(lightbox().querySelector("video.lightbox-video")).not.toBeNull();

    key("ArrowRight");
    expect(notice()).toBeUndefined();
    expect(lightbox().querySelector(".lightbox-spinner")).not.toBeNull();
    loading_images.at(-1)!.dispatchEvent(new Event("error"));
    flush();
    expect(notice()).toBe("This image didn't load");
    expect(button("Zoom in")).toBeNull();
    expect(lightbox().querySelector(".lightbox-spinner")).toBeNull();
    lightbox().querySelector<HTMLButtonElement>(".lightbox-retry")!.click();
    flush();
    expect(notice()).toBeUndefined();
    loading_images.at(-1)!.dispatchEvent(new Event("load"));
    flush();
    expect(lightbox().querySelector(".lightbox-image")!.getAttribute("src")).toBe(
        "/user_uploads/2/ab/one.png",
    );

    // Another one's failure comes late.
    const earlier_image = loading_images.at(-1)!;

    // This one has a preview, which stays.
    key("ArrowRight");
    loading_images.at(-1)!.dispatchEvent(new Event("error"));
    flush();
    expect(notice()).toBeUndefined();
    earlier_image.dispatchEvent(new Event("error"));
    flush();
    expect(notice()).toBeUndefined();
    expect(lightbox().querySelector(".lightbox-image")).not.toBeNull();
    app.dispose();
});
