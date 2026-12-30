// File uploads from the compose box, as in zulip/zulip's upload.ts
// (Apache-2.0): each file gets a placeholder in the message while it
// uploads, which becomes a Markdown link to the file.

import {ApiError} from "../api/client.ts";
import {error_text} from "../api/error_text.ts";
import {$t, intl} from "../i18n.ts";
import type {Realm} from "../state/realm.ts";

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

// What can put right a file that is not uploaded.
export type UploadFix = "try_again" | "choose_another" | "choose_files";

export type UploadProblem = {reason: string; fix?: UploadFix};

const BYTES_IN_MIB = 1024 * 1024;

// Why the file cannot upload, if it cannot, as Zulip's upload.ts
// checks before uploading.
export function upload_problem(
    file: Pick<File, "size">,
    realm: Pick<Realm, "max_file_upload_size_mib">,
): UploadProblem | undefined {
    const limit = realm.max_file_upload_size_mib;
    if (limit === 0) {
        return {reason: $t({defaultMessage: "Your organization has turned uploads off"})};
    }
    const size = file.size / BYTES_IN_MIB;
    if (size <= limit) {
        return undefined;
    }
    // Just over the limit, a rounded size would look like the limit.
    const shown_size = size < limit + 1 ? Math.ceil(size * 10) / 10 : Math.round(size);
    return {
        reason: $t(
            {defaultMessage: "Too large: {size} MB, limit {limit} MB"},
            {size: intl.formatNumber(shown_size), limit: intl.formatNumber(limit)},
        ),
        fix: "choose_another",
    };
}

export function folder_problem(): UploadProblem {
    return {reason: $t({defaultMessage: "Folders can't be added"}), fix: "choose_files"};
}

// Why an upload that began has failed, after a part of the file, from 0
// to 1.
export function failed_upload_problem(error: unknown, progress: number): UploadProblem {
    // fetch() and the upload's requests fail so without a connection.
    if (error instanceof TypeError) {
        return {
            reason: $t(
                {defaultMessage: "Connection lost at {progress}"},
                {progress: format_progress(progress)},
            ),
            fix: "try_again",
        };
    }
    // The server refuses what is too large for the organization's storage,
    // as the size of the file alone was checked before.
    if (error instanceof ApiError && error.http_status === 413 && error.code !== "BAD_RESPONSE") {
        return {reason: $t({defaultMessage: "Your organization has no storage left"})};
    }
    return {
        reason: error_text(error, $t({defaultMessage: "An unknown error occurred."})),
        fix: "try_again",
    };
}

// Rounded down, as only a file that is there is at 100%.
export function format_progress(progress: number): string {
    return intl.formatNumber(Math.floor(progress * 100) / 100, {style: "percent"});
}

// The files in what was dropped, and the names of the folders, which
// cannot upload.
export function dropped_files(transfer: {
    files: Iterable<File>;
    items: Iterable<{
        kind: string;
        webkitGetAsEntry: () => {isDirectory: boolean; name: string} | null;
    }>;
}): {files: File[]; folders: string[]} {
    const files: File[] = [];
    const folders: string[] = [];
    const entries = [...transfer.items]
        .filter((item) => item.kind === "file")
        .map((item) => item.webkitGetAsEntry());
    // The browser lists a folder among the files, too, in the same order.
    for (const [index, file] of [...transfer.files].entries()) {
        const entry = entries[index];
        if (entry?.isDirectory === true) {
            folders.push(entry.name);
        } else {
            files.push(file);
        }
    }
    return {files, folders};
}

export type UploadKind = "image" | "video" | "folder" | "file";

export function upload_kind(filename: string): UploadKind {
    if (/\.(?:avif|gif|heic|jpe?g|png|svg|tiff?|webp)$/i.test(filename)) {
        return "image";
    }
    return /\.(?:m4v|mov|mp4|webm)$/i.test(filename) ? "video" : "file";
}

const upload_link_regex = /!?\[([^\n[\]]*)\]\((\/user_uploads\/[^\s()]+)\)/g;

// Replaces each link to an uploaded file.
export function replace_upload_links(
    text: string,
    replacement: (link: {markdown: string; filename: string}) => string,
): string {
    return text.replaceAll(upload_link_regex, (markdown: string, name: string, url: string) =>
        replacement({
            markdown,
            filename: name === "" ? url.slice(url.lastIndexOf("/") + 1) : name,
        }),
    );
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
