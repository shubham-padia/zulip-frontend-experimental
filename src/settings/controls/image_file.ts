// The checks of an image before it uploads, as zulip/zulip's
// web/src/upload_widget.ts (Apache-2.0).

import {$t} from "../../i18n.ts";

// As the web app's upload.SUPPORTED_IMAGE_TYPES.
export const supported_image_types = [
    "image/avif",
    "image/gif",
    "image/heic",
    "image/jpeg",
    "image/png",
    "image/tiff",
    "image/webp",
];

// For the images that have no limit of their own from the server.
const default_max_size_mib = 5;

// Why a file cannot be uploaded, or undefined if it can.
export function image_file_error(
    file: File,
    max_size_mib: number = default_max_size_mib,
): string | undefined {
    if (file.size > max_size_mib * 1024 * 1024) {
        return $t(
            {defaultMessage: "File size must be at most {max_file_size} MiB."},
            {max_file_size: max_size_mib},
        );
    }
    if (!supported_image_types.includes(file.type)) {
        return $t({defaultMessage: "File type is not supported."});
    }
    return undefined;
}
