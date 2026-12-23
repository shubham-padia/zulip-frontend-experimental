// The dialog that crops an image before it uploads, as the image
// editor of zulip/zulip's web/src/upload_widget.ts (Apache-2.0), in
// the settings dialogs' look.

import "./image_crop_dialog.css";

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {Show, createSignal, onCleanup, onSettled, untrack} from "solid-js";

import {$t} from "../../i18n.ts";
import {MinusIcon, PlusIcon} from "../../icons.tsx";

import type {CropTarget, CroppableImage} from "./image_crop_target.ts";
import {load_croppable_image} from "./image_crop_target.ts";
import type {ImageCropper} from "./image_cropper.ts";
import {SettingsDialog} from "./settings_dialog.tsx";
import {SettingsIconButton} from "./settings_icon_button.tsx";

const ZOOM_STEP = 0.1;

// The image that an upload widget has open to crop.
export function create_image_crop(): {
    image: Accessor<CroppableImage | undefined>;
    // Whether the file opened. It does not if the browser cannot show
    // it; the server may still take it as it is.
    open: (file: File) => Promise<boolean>;
    close: () => void;
} {
    const [image, set_image] = createSignal<CroppableImage | undefined>(undefined);
    const release = (): void => {
        const current = untrack(image);
        if (current !== undefined) {
            URL.revokeObjectURL(current.url);
        }
    };
    const close = (): void => {
        release();
        set_image(undefined);
    };
    onCleanup(release);
    return {
        image,
        async open(file) {
            const loaded = await load_croppable_image(file);
            set_image(loaded);
            return loaded !== undefined;
        },
        close,
    };
}

export function ImageCropDialog(props: {
    image: CroppableImage;
    target: CropTarget;
    // Uploads the cropped image. The dialog shows an error it rejects
    // with, and closes once it resolves.
    on_upload: (file: File) => Promise<unknown>;
    on_close: () => void;
}): JSX.Element {
    const [cropper, set_cropper] = createSignal<ImageCropper | undefined>(undefined);
    const [load_failed, set_load_failed] = createSignal(false);
    let image: HTMLImageElement | undefined;

    onSettled(() => {
        const element = image!;
        const target = untrack(() => props.target);
        let disposed = false;
        let created: ImageCropper | undefined;
        void (async () => {
            try {
                const {create_image_cropper} = await import("./image_cropper.ts");
                if (disposed) {
                    return;
                }
                created = await create_image_cropper(element, target);
                if (disposed) {
                    created.destroy();
                    return;
                }
                set_cropper(created);
            } catch {
                set_load_failed(true);
            }
        })();
        return () => {
            disposed = true;
            created?.destroy();
        };
    });

    async function upload(): Promise<void> {
        const blob = await cropper()!.crop();
        await props.on_upload(new File([blob], props.image.file.name, {type: blob.type}));
    }

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Editing {file_name}"}, {file_name: props.image.file.name})}
            submit_label={$t({defaultMessage: "Save changes"})}
            submit_disabled={cropper() === undefined}
            on_submit={upload}
            on_close={props.on_close}
        >
            <div class="image-crop-area">
                <img
                    ref={(element) => {
                        image = element;
                    }}
                    class="image-crop-source"
                    src={props.image.url}
                    alt=""
                />
            </div>
            <Show when={load_failed()}>
                <p class="image-crop-error" role="alert">
                    {$t({defaultMessage: "Could not load the image editor."})}
                </p>
            </Show>
            <div class="image-crop-controls">
                <SettingsIconButton
                    label={$t({defaultMessage: "Zoom out"})}
                    icon={MinusIcon}
                    disabled={cropper() === undefined}
                    on_click={() => {
                        cropper()?.zoom(-ZOOM_STEP);
                    }}
                />
                <SettingsIconButton
                    label={$t({defaultMessage: "Zoom in"})}
                    icon={PlusIcon}
                    disabled={cropper() === undefined}
                    on_click={() => {
                        cropper()?.zoom(ZOOM_STEP);
                    }}
                />
            </div>
        </SettingsDialog>
    );
}
