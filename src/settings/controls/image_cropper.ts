// Crops an image with Cropper.js, as the image editor of zulip/zulip's
// web/src/upload_widget.ts (Apache-2.0) does.

// Note: this module is loaded with import(), to keep Cropper.js out
// of the initial page load. Do not import it statically.

import Cropper from "cropperjs";
import "cropperjs/dist/cropper.css";

import type {CropTarget} from "./image_crop_target.ts";
import {crop_target_sizes} from "./image_crop_target.ts";

export type ImageCropper = {
    zoom: (ratio: number) => void;
    // The cropped part, scaled down to what the server keeps.
    crop: () => Promise<Blob>;
    destroy: () => void;
};

const MIN_CROP_BOX_HEIGHT_PX = 50;

export async function create_image_cropper(
    image: HTMLImageElement,
    target: CropTarget,
): Promise<ImageCropper> {
    // The logo may have any shape, and starts as wide as the space for
    // it.
    const is_logo = target === "realm_logo";
    const cropper = await new Promise<Cropper>((resolve) => {
        const instance = new Cropper(image, {
            viewMode: 1,
            autoCropArea: 1,
            dragMode: "move",
            minCropBoxHeight: MIN_CROP_BOX_HEIGHT_PX,
            initialAspectRatio: is_logo ? 10 : 1,
            aspectRatio: is_logo ? NaN : 1,
            ready() {
                resolve(instance);
            },
        });
    });
    return {
        zoom(ratio) {
            cropper.zoom(ratio);
        },
        async crop() {
            const {max_width, max_height} = crop_target_sizes[target];
            const canvas = cropper.getCroppedCanvas({
                maxWidth: max_width,
                maxHeight: max_height,
                imageSmoothingQuality: "high",
            });
            return new Promise((resolve, reject) => {
                canvas.toBlob((blob) => {
                    if (blob === null) {
                        reject(new Error("The canvas could not be encoded."));
                    } else {
                        resolve(blob);
                    }
                }, "image/png");
            });
        },
        destroy() {
            cropper.destroy();
        },
    };
}
