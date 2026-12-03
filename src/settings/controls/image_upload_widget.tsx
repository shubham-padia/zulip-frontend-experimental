// An image that its editors may replace or delete, such as the
// organization's icon or logo, as zulip/zulip's
// image_upload_widget.hbs and upload_widget.ts (Apache-2.0). Hovering
// it shows "Upload icon"; clicking it opens the file picker. The file
// uploads at once; a wrong type or size shows an error under it.

import "./image_upload_widget.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {$t} from "../../i18n.ts";
import {CloseIcon} from "../../icons.tsx";
import {error_message} from "../settings_controls.tsx";

export const SUPPORTED_IMAGE_TYPES = new Set([
    "image/avif",
    "image/gif",
    "image/heic",
    "image/jpeg",
    "image/png",
    "image/tiff",
    "image/webp",
]);

// Why the file cannot be uploaded, if it cannot.
export function image_file_error(file: File, max_file_size_mib: number): string | undefined {
    if (!SUPPORTED_IMAGE_TYPES.has(file.type)) {
        return $t({defaultMessage: "File type is not supported."});
    }
    if (file.size > max_file_size_mib * 1024 * 1024) {
        return $t(
            {defaultMessage: "File size must be at most {max_file_size} MiB."},
            {max_file_size: max_file_size_mib},
        );
    }
    return undefined;
}

export function ImageUploadWidget(props: {
    image_url: string;
    // Such as "Upload icon" and "Delete icon".
    upload_text: string;
    delete_text: string;
    can_edit: boolean;
    // Whether there is an uploaded image to delete.
    can_delete: boolean;
    max_file_size_mib: number;
    on_upload: (file: File) => Promise<void>;
    on_delete: () => Promise<void>;
    class?: string;
}): JSX.Element {
    const [busy, set_busy] = createSignal(false);
    const [error, set_error] = createSignal<string>();
    let input: HTMLInputElement | undefined;

    const run = async (request: () => Promise<void>): Promise<void> => {
        set_busy(true);
        set_error(undefined);
        try {
            await request();
        } catch (request_error) {
            set_error(error_message(request_error));
        } finally {
            set_busy(false);
        }
    };

    const on_file_change = (files: FileList | null): void => {
        if (files === null || files.length === 0) {
            return;
        }
        const file = files[0];
        if (files.length > 1 || file === undefined) {
            set_error($t({defaultMessage: "Please just upload one file."}));
            return;
        }
        const file_error = image_file_error(file, props.max_file_size_mib);
        if (file_error !== undefined) {
            set_error(file_error);
            return;
        }
        void run(async () => {
            await props.on_upload(file);
        });
    };

    return (
        <div class={["image-upload-widget", props.class]}>
            <div
                class={[
                    "image-upload-frame",
                    {"image-upload-frame-editable": props.can_edit, "image-upload-busy": busy()},
                ]}
            >
                <img class="image-upload-image" src={props.image_url} alt="" />
                <Show when={props.can_edit}>
                    <button
                        type="button"
                        class="image-upload-button"
                        disabled={busy()}
                        onClick={() => {
                            input?.click();
                        }}
                    >
                        <span class="image-upload-text">{props.upload_text}</span>
                    </button>
                    <Show when={props.can_delete && !busy()}>
                        <button
                            type="button"
                            class="image-upload-delete"
                            aria-label={props.delete_text}
                            data-tooltip={props.delete_text}
                            onClick={() => {
                                void run(props.on_delete);
                            }}
                        >
                            <CloseIcon class="image-upload-delete-icon" />
                        </button>
                    </Show>
                    <input
                        ref={(element) => {
                            input = element;
                        }}
                        type="file"
                        class="image-upload-input"
                        accept={[...SUPPORTED_IMAGE_TYPES].join(",")}
                        tabindex="-1"
                        aria-hidden="true"
                        onChange={(event) => {
                            on_file_change(event.currentTarget.files);
                            event.currentTarget.value = "";
                        }}
                    />
                </Show>
            </div>
            <Show when={error()}>
                {(text) => (
                    <p class="image-upload-error" role="alert">
                        {text()}
                    </p>
                )}
            </Show>
        </div>
    );
}
