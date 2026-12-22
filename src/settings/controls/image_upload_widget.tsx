// An image that its editors may replace or delete, such as the user's
// avatar or the organization's icon, as zulip/zulip's
// image_upload_widget.hbs and upload_widget.ts (Apache-2.0). Hovering
// shows what a click does; a click or a dropped file opens the image
// to crop and upload, after the file's size and type are checked. The
// chip in the corner deletes.

import "./image_upload_widget.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {$t} from "../../i18n.ts";
import {CloseIcon} from "../../icons.tsx";
import {error_message} from "../settings_controls.tsx";

import {ImageCropDialog, create_image_crop} from "./image_crop_dialog.tsx";
import type {CropTarget} from "./image_crop_target.ts";

// As the web app's upload.SUPPORTED_IMAGE_TYPES.
const SUPPORTED_IMAGE_TYPES = [
    "image/avif",
    "image/gif",
    "image/heic",
    "image/jpeg",
    "image/png",
    "image/tiff",
    "image/webp",
];

// Why a file cannot be uploaded, or undefined if it can.
function image_file_error(file: File, max_size_mib: number): string | undefined {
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

export function ImageUploadWidget(props: {
    image_url: string;
    editable: boolean;
    upload_text: string;
    delete_text: string;
    // Shown on hover when the image may not be changed.
    disabled_text?: string;
    can_delete: boolean;
    max_size_mib: number;
    // What the chosen image is cropped for.
    crop_target: CropTarget;
    on_upload: (file: File) => Promise<unknown>;
    // Deletes the image, or asks whether to.
    on_delete: () => Promise<void> | void;
    // While a deletion that was asked about runs.
    busy?: boolean;
    class?: string;
}): JSX.Element {
    const [running, set_running] = createSignal(false);
    const [error, set_error] = createSignal<string | undefined>(undefined);
    const image_crop = create_image_crop();
    const is_busy = (): boolean => running() || props.busy === true;
    let file_input: HTMLInputElement | undefined;

    async function run(request: () => Promise<void> | void): Promise<void> {
        set_running(true);
        set_error(undefined);
        try {
            await request();
        } catch (request_error) {
            set_error(error_message(request_error));
        } finally {
            set_running(false);
        }
    }

    function upload(files: FileList | null | undefined): void {
        const file = files?.[0];
        if (files === null || files === undefined || file === undefined) {
            return;
        }
        if (files.length > 1) {
            set_error($t({defaultMessage: "Please just upload one file."}));
            return;
        }
        const file_error = image_file_error(file, props.max_size_mib);
        if (file_error !== undefined) {
            set_error(file_error);
            return;
        }
        void run(async () => {
            if (!(await image_crop.open(file))) {
                await props.on_upload(file);
            }
        });
    }

    return (
        <div class={["image-upload-widget", props.class]}>
            <div
                class={["image-upload-frame", {"image-upload-busy": is_busy()}]}
                onDragOver={(event) => {
                    if (props.editable) {
                        event.preventDefault();
                    }
                }}
                onDrop={(event) => {
                    if (props.editable) {
                        event.preventDefault();
                        upload(event.dataTransfer?.files);
                    }
                }}
            >
                <img class="image-upload-image" src={props.image_url} alt="" />
                <Show
                    when={props.editable}
                    fallback={
                        <Show when={props.disabled_text}>
                            {(text) => (
                                <span class="image-upload-overlay image-upload-disabled">
                                    {text()}
                                </span>
                            )}
                        </Show>
                    }
                >
                    <button
                        type="button"
                        class="image-upload-overlay image-upload-button"
                        disabled={is_busy()}
                        onClick={() => {
                            file_input?.click();
                        }}
                    >
                        <span class="image-upload-text">{props.upload_text}</span>
                    </button>
                    <Show when={props.can_delete}>
                        <button
                            type="button"
                            class="image-upload-delete"
                            aria-label={props.delete_text}
                            data-tooltip={props.delete_text}
                            disabled={is_busy()}
                            onClick={() => {
                                void run(props.on_delete);
                            }}
                        >
                            <CloseIcon class="image-upload-delete-icon" />
                        </button>
                    </Show>
                    <input
                        ref={(element) => {
                            file_input = element;
                        }}
                        type="file"
                        class="image-upload-input"
                        accept={SUPPORTED_IMAGE_TYPES.join(",")}
                        tabindex="-1"
                        aria-hidden="true"
                        onChange={(event) => {
                            upload(event.currentTarget.files);
                            // So that the same file can be chosen again.
                            event.currentTarget.value = "";
                        }}
                    />
                </Show>
                <Show when={is_busy()}>
                    <span class="image-upload-spinner" role="status">
                        <span class="image-upload-spinner-ring" />
                        <span class="settings-visually-hidden">
                            {$t({defaultMessage: "Uploading…"})}
                        </span>
                    </span>
                </Show>
            </div>
            <Show when={error()}>
                {(message) => (
                    <p class="image-upload-error" role="alert">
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
