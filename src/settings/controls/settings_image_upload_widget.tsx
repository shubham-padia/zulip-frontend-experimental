// An image that the user may replace or delete, such as their
// avatar, as the web app's image_upload_widget.hbs with
// upload_widget.build_direct_upload_widget (Apache-2.0). Hovering
// shows what a click does; a click or a dropped file opens the image
// to crop and upload, after the file's size and type are checked. The × chip deletes.

import "./settings_image_upload_widget.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {$t} from "../../i18n.ts";

import {ImageCropDialog, create_image_crop} from "./image_crop_dialog.tsx";
import type {CropTarget} from "./image_crop_target.ts";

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

export function SettingsImageUploadWidget(props: {
    image_url: string;
    editable: boolean;
    upload_text: string;
    delete_text: string;
    // Shown on hover when the image may not be changed.
    disabled_text: string;
    can_delete: boolean;
    max_size_mib: number;
    // What the chosen image is cropped for.
    crop_target: CropTarget;
    on_upload: (file: File) => Promise<unknown>;
    on_delete: () => void;
    // While a deletion runs.
    busy?: boolean;
    class?: string;
}): JSX.Element {
    const [uploading, set_uploading] = createSignal(false);
    const [error, set_error] = createSignal<string | undefined>(undefined);
    const image_crop = create_image_crop();
    let file_input: HTMLInputElement | undefined;

    async function upload(files: FileList | null | undefined): Promise<void> {
        if (files === null || files === undefined || files.length === 0) {
            return;
        }
        if (files.length > 1) {
            set_error($t({defaultMessage: "Please just upload one file."}));
            return;
        }
        const file = files[0]!;
        const file_error = image_file_error(file, props.max_size_mib);
        set_error(file_error);
        if (file_error !== undefined) {
            return;
        }
        set_uploading(true);
        try {
            if (!(await image_crop.open(file))) {
                await props.on_upload(file);
            }
        } catch (upload_error) {
            set_error(
                upload_error instanceof Error
                    ? upload_error.message
                    : $t({defaultMessage: "Could not upload the file."}),
            );
        } finally {
            set_uploading(false);
            if (file_input !== undefined) {
                // So that the same file can be chosen again.
                file_input.value = "";
            }
        }
    }

    return (
        <div class={["settings-image-upload", props.class]}>
            <div
                class={[
                    "settings-image-upload-frame",
                    {"settings-image-upload-busy": uploading() || props.busy === true},
                ]}
                onDragOver={(event) => {
                    if (props.editable) {
                        event.preventDefault();
                    }
                }}
                onDrop={(event) => {
                    if (props.editable) {
                        event.preventDefault();
                        void upload(event.dataTransfer?.files);
                    }
                }}
            >
                <img class="settings-image-upload-image" src={props.image_url} alt="" />
                <Show
                    when={props.editable}
                    fallback={
                        <span class="settings-image-upload-overlay settings-image-upload-disabled">
                            {props.disabled_text}
                        </span>
                    }
                >
                    <button
                        type="button"
                        class="settings-image-upload-overlay settings-image-upload-button"
                        disabled={uploading() || props.busy === true}
                        onClick={() => {
                            file_input?.click();
                        }}
                    >
                        <span class="settings-image-upload-text">{props.upload_text}</span>
                    </button>
                    <Show when={props.can_delete}>
                        <button
                            type="button"
                            class="settings-image-upload-delete"
                            aria-label={props.delete_text}
                            data-tooltip={props.delete_text}
                            disabled={uploading() || props.busy === true}
                            onClick={() => {
                                props.on_delete();
                            }}
                        >
                            ×
                        </button>
                    </Show>
                    <input
                        ref={(element) => {
                            file_input = element;
                        }}
                        type="file"
                        class="settings-image-upload-file"
                        accept={SUPPORTED_IMAGE_TYPES.join(",")}
                        tabindex="-1"
                        aria-hidden="true"
                        onChange={(event) => {
                            void upload(event.currentTarget.files);
                        }}
                    />
                </Show>
                <Show when={uploading() || props.busy === true}>
                    <span class="settings-image-upload-spinner" role="status">
                        <span class="settings-image-upload-spinner-ring" />
                        <span class="settings-visually-hidden">
                            {$t({defaultMessage: "Uploading…"})}
                        </span>
                    </span>
                </Show>
            </div>
            <Show when={error()}>
                {(message) => (
                    <p class="settings-image-upload-error" role="alert">
                        {message()}
                    </p>
                )}
            </Show>
            <Show when={image_crop.image()}>
                {(image) => (
                    <ImageCropDialog
                        image={image()}
                        target={props.crop_target}
                        on_upload={props.on_upload}
                        on_close={image_crop.close}
                    />
                )}
            </Show>
        </div>
    );
}
