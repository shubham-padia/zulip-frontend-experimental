// What the Send button says where it will leave something out or has to
// wait.

import {$t} from "../i18n.ts";

import {format_progress} from "./compose_upload.ts";
import type {Uploads} from "./create_uploads.tsx";

// A longer name would make the button jump to another line.
const MAX_NAME_LENGTH = 14;

function files_left_out(uploads: Pick<Uploads, "files">): {count: number; name?: string} {
    const failed = uploads.files().filter(({status}) => status.kind === "failed");
    const label = failed[0]?.label ?? "";
    return failed.length === 1 && label.length <= MAX_NAME_LENGTH
        ? {count: 1, name: label}
        : {count: failed.length};
}

// Undefined where the message has all of its files.
export function send_without_files_words(uploads: Pick<Uploads, "files">): string | undefined {
    const {count, name} = files_left_out(uploads);
    if (count === 0) {
        return undefined;
    }
    return name === undefined
        ? $t(
              {
                  defaultMessage:
                      "{count, plural, one {Send without # file} other {Send without # files}}",
              },
              {count},
          )
        : $t({defaultMessage: "Send without {filename}"}, {filename: name});
}

function uploading_words(uploads: Pick<Uploads, "is_uploading" | "progress">): string | undefined {
    return uploads.is_uploading()
        ? $t(
              {defaultMessage: "Uploading, {progress}"},
              {progress: format_progress(uploads.progress())},
          )
        : undefined;
}

export function send_words(
    uploads: Pick<Uploads, "files" | "is_uploading" | "progress">,
    {is_empty, is_over_limit}: {is_empty: boolean; is_over_limit: boolean},
): string | undefined {
    if (is_over_limit) {
        return $t({defaultMessage: "Too long"});
    }
    return uploading_words(uploads) ?? (is_empty ? undefined : send_without_files_words(uploads));
}

// The same for the button that saves an edited message.
export function save_words(uploads: Pick<Uploads, "files" | "is_uploading" | "progress">): string {
    const uploading = uploading_words(uploads);
    if (uploading !== undefined) {
        return uploading;
    }
    const {count, name} = files_left_out(uploads);
    if (count === 0) {
        return $t({defaultMessage: "Save"});
    }
    return name === undefined
        ? $t(
              {
                  defaultMessage:
                      "{count, plural, one {Save without # file} other {Save without # files}}",
              },
              {count},
          )
        : $t({defaultMessage: "Save without {filename}"}, {filename: name});
}
