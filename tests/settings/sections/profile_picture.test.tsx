import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import type {create_image_cropper as create_image_cropper_type} from "../../../src/settings/controls/image_cropper.ts";
import {ProfilePicture} from "../../../src/settings/sections/profile_picture.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {stub_dialog_api} from "../../fixtures/dialog.ts";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";

const {create_image_cropper} = vi.hoisted(() => ({
    create_image_cropper: vi.fn<typeof create_image_cropper_type>(async () => {
        await Promise.resolve();
        return {
            zoom_to: vi.fn(),
            turn: vi.fn(),
            async crop(): Promise<Blob> {
                await Promise.resolve();
                return new Blob(["cropped"], {type: "image/png"});
            },
            destroy: vi.fn(),
        };
    }),
}));
// jsdom does not lay out or draw images.
vi.mock(import("../../../src/settings/controls/image_cropper.ts"), () => ({
    create_image_cropper,
}));

const create_url = vi.fn(() => "blob:image");
const revoke_url = vi.fn();
let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_dialog_api();
    URL.createObjectURL = create_url;
    URL.revokeObjectURL = revoke_url;
    HTMLImageElement.prototype.decode = vi.fn();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
    Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
});

async function settle(): Promise<void> {
    await vi.dynamicImportSettled();
    for (let i = 0; i < 2; i += 1) {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
    }
}

function render_picture(settings_data: Record<string, unknown> = {}): RenderedApp {
    const state = make_app_state({
        settings_data: {avatar_source: "U", max_avatar_file_size_mib: 5, ...settings_data},
    });
    state.users[state.current_user_id]!.role = 400;
    rendered = render_with_app(() => <ProfilePicture image_url="/me-medium.png" />, {state});
    return rendered;
}

function button(container: HTMLElement, label: string): HTMLButtonElement | undefined {
    return [...container.querySelectorAll("button")].find(
        (element) => element.textContent === label,
    );
}

function open_window(container: HTMLElement): void {
    button(container, "Upload new profile picture")!.click();
    flush();
}

const photo = new File(["photo"], "me.jpg", {type: "image/jpeg"});

async function choose(container: HTMLElement, files: File[]): Promise<void> {
    const input = container.querySelector<HTMLInputElement>("input[type=file]")!;
    Object.defineProperty(input, "files", {value: files, configurable: true});
    input.dispatchEvent(new Event("change", {bubbles: true}));
    await settle();
}

function may_drop(target: Element): boolean {
    const event = new Event("dragover", {bubbles: true, cancelable: true});
    target.dispatchEvent(event);
    return event.defaultPrevented;
}

function drop(target: Element, files: File[]): DragEvent {
    const event = new Event("drop", {bubbles: true, cancelable: true});
    Object.defineProperty(event, "dataTransfer", {value: {files}});
    target.dispatchEvent(event);
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
    return event as DragEvent;
}

function error_text(container: HTMLElement): string | undefined {
    return container.querySelector(":scope dialog [role=alert]")?.textContent;
}

it("shows a cropped picture where others will see it, and uploads it", async () => {
    const fetch_mock = stub_fetch_routes({
        "/json/users/me/avatar": () => success_response({avatar_url: "/new.png"}),
    });
    const {container} = render_picture();
    open_window(container);
    const places = container.querySelector(".picture-places")!;
    expect(places.textContent).toContain("Iago");
    expect(places.querySelectorAll('img[src="/me-medium.png"]')).toHaveLength(3);
    expect(button(container, "Use this picture")).toBeUndefined();

    await choose(container, [photo]);
    const style = {width: "200%", height: "150%", transform: "translate(-10%, 0%)"};
    create_image_cropper.mock.calls[0]![2]({zoom: 0.5, style});
    flush();
    const previews = [...places.querySelectorAll<HTMLImageElement>('img[src="blob:image"]')];
    expect(previews.map((preview) => preview.style.width)).toEqual(["200%", "200%", "200%"]);

    button(container, "Use this picture")!.click();
    await settle();
    const [, init] = fetch_mock.mock.calls[0]!;
    expect(init?.method).toBe("POST");
    const body = init?.body;
    expect(body instanceof FormData && body.get("file")).toMatchObject({
        name: "me.jpg",
        type: "image/png",
    });
    expect(container.querySelector("dialog")).toBeNull();
});

it("says why a file cannot be used", async () => {
    const {container} = render_picture({max_avatar_file_size_mib: 1});
    open_window(container);
    const pick = vi.spyOn(container.querySelector<HTMLInputElement>("input[type=file]")!, "click");
    button(container, "Choose a photo")!.click();
    expect(pick).toHaveBeenCalledOnce();
    await choose(container, []);
    expect(error_text(container)).toBeUndefined();
    await choose(container, [new File(["pdf"], "cv.pdf", {type: "application/pdf"})]);
    expect(error_text(container)).toBe("cv.pdf cannot be used. A JPG, PNG, WebP or GIF works.");
    await choose(container, [photo, photo]);
    expect(error_text(container)).toBe("Please just upload one file.");
    await choose(container, [
        new File([new Uint8Array(1024 * 1024 + 1)], "big.png", {type: "image/png"}),
    ]);
    expect(error_text(container)).toContain("1");
    await choose(container, [photo]);
    expect(error_text(container)).toBeUndefined();
    expect(button(container, "Use this picture")).toBeDefined();
});

it("uploads a picture as it is if the browser cannot show it", async () => {
    HTMLImageElement.prototype.decode = vi.fn(async () => {
        await Promise.resolve();
        throw new Error("EncodingError");
    });
    let response = json_response(400, {result: "error", msg: "Bad image", code: "BAD_REQUEST"});
    const fetch_mock = stub_fetch_routes({"/json/users/me/avatar": () => response});
    const {container} = render_picture();
    open_window(container);
    await choose(container, [photo]);
    expect(error_text(container)).toBe("Bad image");
    response = success_response({avatar_url: "/new.png"});
    await choose(container, [photo]);
    expect(fetch_mock).toHaveBeenCalledTimes(2);
    expect(error_text(container)).toBeUndefined();
    button(container, "Done")!.click();
    flush();
    expect(container.querySelector("dialog")).toBeNull();
});

it("lets go of a picture that opens after the window has closed", async () => {
    const decoded = Promise.withResolvers<undefined>();
    HTMLImageElement.prototype.decode = vi.fn(async () => decoded.promise);
    const fetch_mock = stub_fetch_routes({});
    const {container} = render_picture();
    open_window(container);
    await choose(container, [photo]);
    button(container, "Done")!.click();
    flush();
    decoded.resolve(undefined);
    await settle();
    expect(revoke_url).toHaveBeenCalledWith("blob:image");
    expect(fetch_mock).not.toHaveBeenCalled();
});

it("opens with a picture that is dropped on the current one", async () => {
    const {container} = render_picture();
    const frame = container.querySelector(".image-upload-frame")!;
    drop(frame, []);
    flush();
    expect(container.querySelector("dialog")).toBeNull();
    expect(may_drop(frame)).toBe(true);
    expect(drop(frame, [photo]).defaultPrevented).toBe(true);
    flush();
    await settle();
    expect(button(container, "Use this picture")).toBeDefined();
    // Another one can be dropped on the window.
    drop(container.querySelector(".profile-picture-columns")!, [photo]);
    await settle();
    expect(create_image_cropper).toHaveBeenCalledTimes(2);
});

it("deletes the picture once that is confirmed", async () => {
    const fetch_mock = stub_fetch_routes({"/json/users/me/avatar": () => success_response({})});
    const {container, update} = render_picture();
    open_window(container);
    button(container, "Delete")!.click();
    flush();
    const confirmation = [...container.querySelectorAll("dialog")].at(-1)!;
    expect(confirmation.textContent).toContain(
        "Are you sure you want to delete your profile picture?",
    );
    button(confirmation, "Confirm")!.click();
    await settle();
    expect(fetch_mock.mock.calls[0]![1]?.method).toBe("DELETE");
    update((draft) => {
        draft.settings_data["avatar_source"] = "G";
    });
    expect(container.querySelectorAll("dialog")).toHaveLength(1);
    expect(button(container, "Delete")).toBeUndefined();
    expect(document.activeElement).toBe(button(container, "Choose a photo"));
});

it("moves the focus also if the picture is gone before the server answers", async () => {
    const answer = Promise.withResolvers<Response>();
    stub_fetch_routes({"/json/users/me/avatar": async () => answer.promise});
    const {container, update} = render_picture();
    open_window(container);
    button(container, "Delete")!.click();
    flush();
    const confirmation = [...container.querySelectorAll("dialog")].at(-1)!;
    button(confirmation, "Confirm")!.click();
    update((draft) => {
        draft.settings_data["avatar_source"] = "G";
    });
    // As in a browser, where nothing behind the question can have it.
    button(confirmation, "Cancel")!.focus();
    answer.resolve(success_response({}));
    await settle();
    expect(document.activeElement).toBe(button(container, "Choose a photo"));
});

it("takes no other photo while one is saved", async () => {
    const answer = Promise.withResolvers<Response>();
    stub_fetch_routes({"/json/users/me/avatar": async () => answer.promise});
    const {container} = render_picture();
    open_window(container);
    await choose(container, [photo]);
    button(container, "Use this picture")!.click();
    await settle();
    drop(container.querySelector("dialog")!, [photo]);
    await settle();
    expect(create_url).toHaveBeenCalledTimes(1);
    answer.resolve(success_response({}));
    await settle();
    expect(container.querySelector("dialog")).toBeNull();
});

it("takes no picture where the organization does not allow it", () => {
    const {container} = render_picture({realm_avatar_changes_disabled: true});
    const frame = container.querySelector(".image-upload-frame")!;
    expect(frame.textContent).toContain("Avatar changes are disabled in this organization.");
    expect(may_drop(frame)).toBe(false);
    expect(drop(frame, [photo]).defaultPrevented).toBe(false);
    flush();
    expect(container.querySelector("dialog")).toBeNull();
});
