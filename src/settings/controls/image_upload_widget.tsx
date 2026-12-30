// An image that its editors may replace or delete, such as the
// organization's icon, as zulip/zulip's
// image_upload_widget.hbs and upload_widget.ts (Apache-2.0). Hovering
// shows what a click does; a click or a dropped file opens the image
// to crop and upload, after the file's size and type are checked. The
// chip in the corner deletes.

import "./image_upload_widget.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {Spinner} from "../../controls/spinner.tsx";
import {$t} from "../../i18n.ts";
import {CloseIcon} from "../../icons.tsx";
import {error_message} from "../save_status.tsx";

import {ImageCropDialog, create_image_crop} from "./image_crop_dialog.tsx";
import type {CropTarget} from "./image_crop_target.ts";
import {SUPPORTED_IMAGE_TYPES, image_file_error} from "./image_file.ts";

export function ImageUploadWidget(props: {
    image_url: string;
    // Shown when the image can't be loaded.
    fallback?: JSX.Element;
    editable: boolean;
    upload_text: string;
    delete_text: string;
    can_delete: boolean;
    max_size_mib: number;
    // What the chosen image is cropped for.
    crop_target: CropTarget;
    on_upload: (file: File) => Promise<unknown>;
    on_delete: () => Promise<void> | void;
    class?: string;
}): JSX.Element {
    const [running, set_running] = createSignal(false);
    const [error, set_error] = createSignal<string | undefined>(undefined);
    // A new image has another URL.
    const [failed_url, set_failed_url] = createSignal<string | undefined>(undefined);
    const image_crop = create_image_crop();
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
            if ((await image_crop.open(file)) === "cannot_show") {
                await props.on_upload(file);
            }
        });
    }

    return (
        <div class={["image-upload-widget", props.class]}>
            <div
                class={["image-upload-frame", {"image-upload-busy": running()}]}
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
                <Show
                    when={props.fallback !== undefined && failed_url() === props.image_url}
                    fallback={
                        <img
                            class="image-upload-image"
                            src={props.image_url}
                            alt=""
                            onError={() => {
                                set_failed_url(props.image_url);
                            }}
                        />
                    }
                >
                    {props.fallback}
                </Show>
                <Show when={props.editable}>
                    <button
                        type="button"
                        class="image-upload-overlay image-upload-button"
                        disabled={running()}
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
                            disabled={running()}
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
                <Show when={running()}>
                    <span class="image-upload-spinner" role="status">
                        <Spinner class="image-upload-spinner-ring" />
                        <span class="visually-hidden">{$t({defaultMessage: "Uploading…"})}</span>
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
