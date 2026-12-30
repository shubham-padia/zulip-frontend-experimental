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
