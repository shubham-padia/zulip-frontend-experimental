// What a cropped image is for.
export type CropTarget = "user_avatar" | "realm_icon" | "realm_logo";

// The sizes the server scales images down to, in its
// zerver/lib/thumbnail.py, so that no larger file is uploaded.
export const crop_target_sizes: Record<CropTarget, {max_width: number; max_height: number}> = {
    user_avatar: {max_width: 500, max_height: 500},
    realm_icon: {max_width: 100, max_height: 100},
    realm_logo: {max_width: 1000, max_height: 100},
};

// The most an image can be enlarged, from where all of it shows.
const MAX_ZOOM_RATIO = 5;

// A slider's place, from 0 to 1, for how large the image is drawn. Each
// step enlarges by the same factor, wherever the slider is.
export function zoom_of_ratio(ratio: number, whole_image_ratio: number): number {
    const zoom = Math.log(ratio / whole_image_ratio) / Math.log(MAX_ZOOM_RATIO);
    return Math.min(Math.max(zoom, 0), 1);
}

export function ratio_of_zoom(zoom: number, whole_image_ratio: number): number {
    return whole_image_ratio * MAX_ZOOM_RATIO ** zoom;
}

// How to draw the image so that the cropped part fills the box around
// it, whatever the size of that.
export type CroppedImageStyle = {width: string; height: string; transform: string};

export type CropView = {zoom: number; style: CroppedImageStyle};

type Box = {left: number; top: number; width: number; height: number};

// The canvas is the space that the image takes once it is turned, and
// the image's own box, before turning, is placed in it.
export function cropped_image_style(crop: {
    image: Box & {rotate?: number};
    canvas: Box;
    crop_box: Box;
}): CroppedImageStyle {
    const {image, canvas, crop_box} = crop;
    const percent = (part: number, whole: number): string => `${(part / whole) * 100}%`;
    const left = canvas.left + image.left - crop_box.left;
    const top = canvas.top + image.top - crop_box.top;
    return {
        width: percent(image.width, crop_box.width),
        height: percent(image.height, crop_box.height),
        transform: `translate(${percent(left, image.width)}, ${percent(top, image.height)}) rotate(${image.rotate ?? 0}deg)`,
    };
}

export type CroppableImage = {file: File; url: string};

// The file as an image to crop, or undefined if the browser cannot
// show its format, such as HEIC in most browsers. The caller must
// revoke the URL.
export async function load_croppable_image(file: File): Promise<CroppableImage | undefined> {
    let url: string | undefined;
    try {
        url = URL.createObjectURL(file);
        const image = new Image();
        image.src = url;
        await image.decode();
        return {file, url};
    } catch {
        if (url !== undefined) {
            URL.revokeObjectURL(url);
        }
        return undefined;
    }
}
