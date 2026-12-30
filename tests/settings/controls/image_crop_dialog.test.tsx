import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {ImageCropArea} from "../../../src/settings/controls/image_crop_area.tsx";
import type {CropTarget} from "../../../src/settings/controls/image_crop_target.ts";
import type {create_image_cropper as create_image_cropper_type} from "../../../src/settings/controls/image_cropper.ts";
import {ImageUploadWidget} from "../../../src/settings/controls/image_upload_widget.tsx";
import {stub_dialog_api} from "../../fixtures/dialog.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";

const {create_image_cropper, cropper} = vi.hoisted(() => {
    const cropper = {
        zoom_to: vi.fn(),
        turn: vi.fn(),
        crop: vi.fn(async (): Promise<Blob> => {
            await Promise.resolve();
            return new Blob(["cropped"], {type: "image/png"});
        }),
        destroy: vi.fn(),
    };
    return {
        cropper,
        create_image_cropper: vi.fn<typeof create_image_cropper_type>(async () => {
            await Promise.resolve();
            return cropper;
        }),
    };
});
// jsdom does not lay out or draw images.
vi.mock(import("../../../src/settings/controls/image_cropper.ts"), () => ({
    create_image_cropper,
}));

const revoke_url = vi.fn();
let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_dialog_api();
    URL.createObjectURL = vi.fn(() => "blob:image");
    URL.revokeObjectURL = revoke_url;
    HTMLImageElement.prototype.decode = vi.fn();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.clearAllMocks();
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
    Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
});

async function settle(): Promise<void> {
    await vi.dynamicImportSettled();
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

async function choose_image(
    on_upload: (file: File) => Promise<void>,
    crop_target: CropTarget = "realm_icon",
): Promise<HTMLElement> {
    const {container} = (rendered = render_with_app(() => (
        <ImageUploadWidget
            image_url="/icon.png"
            upload_text="Upload icon"
            delete_text="Delete icon"
            editable={true}
            can_delete={false}
            max_size_mib={5}
            crop_target={crop_target}
            on_upload={on_upload}
            on_delete={vi.fn()}
        />
    )));
    const input = container.querySelector<HTMLInputElement>("input[type=file]")!;
    const file = new File(["photo"], "photo.jpg", {type: "image/jpeg"});
    Object.defineProperty(input, "files", {value: [file], configurable: true});
    input.dispatchEvent(new Event("change", {bubbles: true}));
    await settle();
    await settle();
    return container;
}

function button(container: HTMLElement, label: string): HTMLButtonElement {
    return [...container.querySelectorAll("button")].find(
        (element) => element.textContent === label || element.getAttribute("aria-label") === label,
    )!;
}

it("uploads the cropped part of the image, and closes", async () => {
    const on_upload = vi.fn(async (_file: File): Promise<void> => {
        await Promise.resolve();
    });
    const container = await choose_image(on_upload);
    expect(on_upload).not.toHaveBeenCalled();
    expect(container.querySelector(":scope dialog h2")?.textContent).toBe("Editing photo.jpg");
    expect(create_image_cropper).toHaveBeenCalledWith(
        container.querySelector(".image-crop-source"),
        "realm_icon",
        expect.any(Function),
    );
    button(container, "Zoom in").click();
    expect(cropper.zoom_to).toHaveBeenLastCalledWith(0.1);
    // The slider follows the image, which a wheel can zoom too.
    const on_change = create_image_cropper.mock.calls[0]![2];
    on_change({zoom: 0.95, style: {width: "100%", height: "100%", transform: "none"}});
    flush();
    const slider = container.querySelector<HTMLInputElement>("input[type=range]")!;
    expect(slider.valueAsNumber).toBe(0.95);
    expect(slider.getAttribute("aria-valuetext")).toBe("95%");
    button(container, "Zoom in").click();
    expect(cropper.zoom_to).toHaveBeenLastCalledWith(1);
    button(container, "Zoom out").click();
    expect(cropper.zoom_to).toHaveBeenLastCalledWith(expect.closeTo(0.85));
    slider.value = "0.3";
    slider.dispatchEvent(new Event("input", {bubbles: true}));
    expect(cropper.zoom_to).toHaveBeenLastCalledWith(0.3);
    button(container, "Rotate").click();
    expect(cropper.turn).toHaveBeenCalledOnce();

    button(container, "Save changes").click();
    await settle();
    expect(on_upload.mock.calls[0]![0]).toMatchObject({name: "photo.jpg", type: "image/png"});
    expect(container.querySelector("dialog")).toBeNull();
    expect(cropper.destroy).toHaveBeenCalledOnce();
    expect(revoke_url).toHaveBeenCalledWith("blob:image");
});

it("stays open with the server's error, and uploads nothing if cancelled", async () => {
    const on_upload = vi.fn(async (): Promise<void> => {
        await Promise.resolve();
        throw new Error("Bad image");
    });
    const container = await choose_image(on_upload);
    button(container, "Save changes").click();
    await settle();
    expect(container.querySelector(":scope dialog [role=alert]")).not.toBeNull();
    button(container, "Cancel").click();
    flush();
    expect(container.querySelector("dialog")).toBeNull();
    expect(on_upload).toHaveBeenCalledOnce();
});

it("uploads an image as it is if the browser cannot show it", async () => {
    HTMLImageElement.prototype.decode = vi.fn(async () => {
        await Promise.resolve();
        throw new Error("EncodingError");
    });
    const on_upload = vi.fn(async (_file: File): Promise<void> => {
        await Promise.resolve();
    });
    const container = await choose_image(on_upload);
    expect(container.querySelector("dialog")).toBeNull();
    expect(on_upload.mock.calls[0]![0].type).toBe("image/jpeg");
    expect(revoke_url).toHaveBeenCalledOnce();
});

it("says so when the image editor does not load", async () => {
    create_image_cropper.mockRejectedValueOnce(
        new Error("Failed to fetch dynamically imported module"),
    );
    const container = await choose_image(vi.fn());
    expect(container.querySelector(":scope dialog [role=alert]")?.textContent).toBe(
        "Could not load the image editor.",
    );
    expect(button(container, "Save changes").disabled).toBe(true);
});

it("lets go of an image editor that loads after the dialog has closed", async () => {
    const created = Promise.withResolvers<typeof cropper>();
    create_image_cropper.mockReturnValueOnce(created.promise);
    const container = await choose_image(vi.fn());
    button(container, "Cancel").click();
    flush();
    created.resolve(cropper);
    await settle();
    expect(cropper.destroy).toHaveBeenCalledOnce();

    // Before its code has loaded, it is not even made.
    rendered?.dispose();
    create_image_cropper.mockClear();
    rendered = render_with_app(() => (
        <ImageCropArea
            image={{file: new File(["photo"], "photo.jpg"), url: "blob:image"}}
            target="realm_icon"
            on_ready={vi.fn()}
        />
    ));
    rendered.dispose();
    await settle();
    expect(create_image_cropper).not.toHaveBeenCalled();
});
