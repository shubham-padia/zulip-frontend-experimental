// Crops an image with Cropper.js, as the image editor of zulip/zulip's
// web/src/upload_widget.ts (Apache-2.0) does.

// Note: this module is loaded with import(), to keep Cropper.js out
// of the initial page load. Do not import it statically.

import Cropper from "cropperjs";
import "cropperjs/dist/cropper.css";

import type {CropTarget, CropView} from "./image_crop_target.ts";
import {
    crop_target_sizes,
    cropped_image_style,
    ratio_of_zoom,
    zoom_of_ratio,
} from "./image_crop_target.ts";

export type ImageCropper = {
    // Between 0, where the whole image shows, and 1.
    zoom_to: (zoom: number) => void;
    // Turns the image a quarter clockwise, and starts again with as
    // much of it as fits.
    turn: () => void;
    // The cropped part, scaled down to what the server keeps.
    crop: () => Promise<Blob>;
    destroy: () => void;
};

const MIN_CROP_BOX_HEIGHT_PX = 50;

// How wide a logo starts, for its height.
const LOGO_ASPECT_RATIO = 10;

// How large the image is drawn when all of it shows. It changes when
// the window does, such as when a phone is turned.
function whole_image_ratio(cropper: Cropper): number {
    const container = cropper.getContainerData();
    const image = cropper.getCanvasData();
    return Math.min(container.width / image.naturalWidth, container.height / image.naturalHeight);
}

export async function create_image_cropper(
    image: HTMLImageElement,
    target: CropTarget,
    // Told whenever the user moves the image or the part to keep.
    on_change: (view: CropView) => void,
): Promise<ImageCropper> {
    // The logo may have any shape, and starts as wide as the space for
    // it.
    const is_logo = target === "realm_logo";
    // False until it is ready, and while the image turns.
    let is_settled = false;

    const cropper = await new Promise<Cropper>((resolve) => {
        const instance = new Cropper(image, {
            viewMode: 1,
            autoCropArea: 1,
            dragMode: "move",
            // Browsers turn a photo as its camera says, also in a
            // canvas. Cropper.js would turn only its own copy.
            checkOrientation: false,
            minCropBoxHeight: MIN_CROP_BOX_HEIGHT_PX,
            initialAspectRatio: is_logo ? LOGO_ASPECT_RATIO : 1,
            aspectRatio: is_logo ? NaN : 1,
            ready() {
                resolve(instance);
            },
            crop() {
                report_change(instance);
            },
            // The wheel and two fingers stop where the slider ends.
            zoom(event) {
                if (
                    event.detail.ratio > event.detail.oldRatio &&
                    event.detail.ratio > ratio_of_zoom(1, whole_image_ratio(instance)) * 1.001
                ) {
                    event.preventDefault();
                }
            },
        });
    });

    function report_change(instance: Cropper): void {
        if (!is_settled) {
            return;
        }
        const image_data = instance.getImageData();
        on_change({
            zoom: zoom_of_ratio(
                image_data.width / image_data.naturalWidth,
                whole_image_ratio(instance),
            ),
            style: cropped_image_style({
                image: image_data,
                canvas: instance.getCanvasData(),
                crop_box: instance.getCropBoxData(),
            }),
        });
    }

    function start(): void {
        is_settled = true;
        report_change(cropper);
    }

    start();

    return {
        zoom_to(zoom) {
            cropper.zoomTo(ratio_of_zoom(zoom, whole_image_ratio(cropper)));
        },
        turn() {
            is_settled = false;
            // The crop box would keep the image from getting smaller.
            cropper.clear();
            cropper.rotate(90);
            const container = cropper.getContainerData();
            const turned = cropper.getCanvasData();
            const ratio = whole_image_ratio(cropper);
            const width = turned.naturalWidth * ratio;
            const height = turned.naturalHeight * ratio;
            const left = (container.width - width) / 2;
            const top = (container.height - height) / 2;
            cropper.setCanvasData({left, top, width, height});
            cropper.crop();
            const crop_width = is_logo ? width : Math.min(width, height);
            const crop_height = is_logo
                ? Math.min(height, Math.max(width / LOGO_ASPECT_RATIO, MIN_CROP_BOX_HEIGHT_PX))
                : crop_width;
            cropper.setCropBoxData({
                left: left + (width - crop_width) / 2,
                top: top + (height - crop_height) / 2,
                width: crop_width,
                height: crop_height,
            });
            start();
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
