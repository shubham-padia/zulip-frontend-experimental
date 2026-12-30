// The dialog that crops an image before it uploads, as the image
// editor of zulip/zulip's web/src/upload_widget.ts (Apache-2.0), in
// the settings dialogs' look.

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {createSignal, onCleanup, untrack} from "solid-js";

import {$t} from "../../i18n.ts";

import {ImageCropArea, cropped_file} from "./image_crop_area.tsx";
import type {CropTarget, CroppableImage} from "./image_crop_target.ts";
import {load_croppable_image} from "./image_crop_target.ts";
import type {ImageCropper} from "./image_cropper.ts";
import {SettingsDialog} from "./settings_dialog.tsx";

// The image that an upload widget has open to crop.
export function create_image_crop(): {
    image: Accessor<CroppableImage | undefined>;
    // The server may still take a file that the browser cannot show.
    // "closed" if what shows it was gone before the file had opened.
    open: (file: File) => Promise<"open" | "cannot_show" | "closed">;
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
    let is_disposed = false;
    onCleanup(() => {
        is_disposed = true;
        release();
    });
    return {
        image,
        async open(file) {
            const loaded = await load_croppable_image(file);
            if (is_disposed) {
                if (loaded !== undefined) {
                    URL.revokeObjectURL(loaded.url);
                }
                return "closed";
            }
            // Another image may have been open.
            release();
            set_image(loaded);
            return loaded === undefined ? "cannot_show" : "open";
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

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Editing {file_name}"}, {file_name: props.image.file.name})}
            submit_label={$t({defaultMessage: "Save changes"})}
            submit_disabled={cropper() === undefined}
            on_submit={async () => {
                await props.on_upload(await cropped_file(cropper()!, props.image));
            }}
            on_close={props.on_close}
        >
            <ImageCropArea image={props.image} target={props.target} on_ready={set_cropper} />
        </SettingsDialog>
    );
}
