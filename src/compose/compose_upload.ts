// File uploads from the compose box, as in zulip/zulip's upload.ts
// (Apache-2.0): each file gets a placeholder in the message while it
// uploads, which becomes a Markdown link to the file.

import {$t} from "../i18n.ts";
import type {Realm} from "../state/types.ts";

// The image types that the server makes thumbnails for, as Zulip's
// THUMBNAIL_ACCEPT_IMAGE_TYPES in zerver/lib/thumbnail.py.
const supported_image_types = new Set([
    "image/avif",
    "image/gif",
    "image/heic",
    "image/jpeg",
    "image/png",
    "image/tiff",
    "image/webp",
]);

// The audio types that messages play inline, as Zulip's
// AUDIO_INLINE_MIME_TYPES in zerver/lib/mime_types.py.
const supported_audio_types = new Set([
    "audio/aac",
    "audio/flac",
    "audio/mp4",
    "audio/mpeg",
    "audio/vnd.wave",
    "audio/wav",
    "audio/webm",
    "audio/x-wav",
]);

// The text that holds a file's place in the message while it
// uploads, as Zulip's get_translated_status.
export function upload_placeholder(filename: string): string {
    return `[${$t({defaultMessage: "Uploading {filename}…"}, {filename})}]()`;
}

// The Markdown for an uploaded file, as Zulip's upload.ts writes it.
// The ! that shows an image or plays audio in the message needs a
// server that renders it: feature level 437 for images and 405 for
// audio.
export function upload_markdown(
    file_type: string,
    result: {url: string; filename: string},
    zulip_feature_level: number,
): string {
    const link = `[${result.filename.replaceAll(/[[\]]/g, "")}](${result.url})`;
    const embeds =
        (supported_image_types.has(file_type) && zulip_feature_level >= 437) ||
        (supported_audio_types.has(file_type) && zulip_feature_level >= 405);
    return embeds ? `!${link}` : link;
}

// Why the file cannot upload, if it cannot, as Zulip's upload.ts
// checks before uploading.
export function upload_error(
    file: Pick<File, "name" | "size">,
    realm: Pick<Realm, "max_file_upload_size_mib">,
): string | undefined {
    if (realm.max_file_upload_size_mib === 0) {
        return $t({
            defaultMessage: "File and image uploads have been disabled for this organization.",
        });
    }
    if (file.size > realm.max_file_upload_size_mib * 1024 * 1024) {
        return $t(
            {
                defaultMessage:
                    "{file} exceeds the maximum file size for attachments ({variable} MB).",
            },
            {file: file.name, variable: realm.max_file_upload_size_mib},
        );
    }
    return undefined;
}

// As Zulip's contains_folder: whether the dropped items include a
// folder, which cannot upload.
export function contains_folder(
    items: Iterable<{kind: string; webkitGetAsEntry: () => {isDirectory: boolean} | null}>,
): boolean {
    for (const item of items) {
        if (item.kind === "file" && item.webkitGetAsEntry()?.isDirectory === true) {
            return true;
        }
    }
    return false;
}

export function folder_upload_error(): string {
    return $t({
        defaultMessage: "Folders can't be uploaded. Instead, please upload the files you need.",
    });
}

// As Zulip's compose_ui.replace_syntax: replaces the first copy of
// old_text, keeping the cursor where it was in the text around it.
// Returns undefined when old_text is not in the text.
export function replace_text(
    input: {text: string; start: number; end: number},
    old_text: string,
    new_text: string,
): {text: string; start: number; end: number} | undefined {
    const index = input.text.indexOf(old_text);
    if (index === -1) {
        return undefined;
    }
    const shift = (position: number): number => {
        if (position <= index) {
            return position;
        }
        if (position >= index + old_text.length) {
            return position + new_text.length - old_text.length;
        }
        return index + new_text.length;
    };
    return {
        text: input.text.slice(0, index) + new_text + input.text.slice(index + old_text.length),
        start: shift(input.start),
        end: shift(input.end),
    };
}
