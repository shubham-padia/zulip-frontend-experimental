// Checks an image file before it uploads, as zulip/zulip's
// web/src/upload_widget.ts (Apache-2.0).

import {$t} from "../../i18n.ts";

// As the web app's upload.SUPPORTED_IMAGE_TYPES.
export const SUPPORTED_IMAGE_TYPES = [
    "image/avif",
    "image/gif",
    "image/heic",
    "image/jpeg",
    "image/png",
    "image/tiff",
    "image/webp",
];

// The web app's limit for images without a limit of their own, such as
// custom emoji.
export const DEFAULT_MAX_IMAGE_SIZE_MIB = 5;

export function unsupported_image_text(file: File): string {
    return $t(
        {defaultMessage: "{file_name} cannot be used. A JPG, PNG, WebP or GIF works."},
        {file_name: file.name},
    );
}

// Why a file cannot be uploaded, or undefined if it can.
export function image_file_error(file: File, max_size_mib: number): string | undefined {
    if (file.size > max_size_mib * 1024 * 1024) {
        return $t(
            {defaultMessage: "File size must be at most {max_file_size} MiB."},
            {max_file_size: max_size_mib},
        );
    }
    if (!SUPPORTED_IMAGE_TYPES.includes(file.type)) {
        return $t({defaultMessage: "File type is not supported."});
    }
    return undefined;
}
