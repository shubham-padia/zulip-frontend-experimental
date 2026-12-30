// The image that is being cropped, with the controls below it.

import "./image_crop_area.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, flush, onSettled, untrack} from "solid-js";

import {$t} from "../../i18n.ts";
import {MinusIcon, PlusIcon, RotateIcon} from "../../icons.tsx";

import type {CropTarget, CropView, CroppableImage} from "./image_crop_target.ts";
import type {ImageCropper} from "./image_cropper.ts";
import {SettingsIconButton} from "./settings_icon_button.tsx";

const ZOOM_STEP = 0.1;

export async function cropped_file(cropper: ImageCropper, image: CroppableImage): Promise<File> {
    const blob = await cropper.crop();
    return new File([blob], image.file.name, {type: blob.type});
}

export function ImageCropArea(props: {
    image: CroppableImage;
    target: CropTarget;
    // Once the image can be cropped.
    on_ready: (cropper: ImageCropper) => void;
    on_change?: (view: CropView) => void;
}): JSX.Element {
    const [cropper, set_cropper] = createSignal<ImageCropper | undefined>(undefined);
    const [zoom, set_zoom] = createSignal(0);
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
                created = await create_image_cropper(element, target, (view) => {
                    if (!disposed) {
                        set_zoom(view.zoom);
                        props.on_change?.(view);
                    }
                });
                if (disposed) {
                    created.destroy();
                    return;
                }
                set_cropper(created);
                props.on_ready(created);
            } catch {
                set_load_failed(true);
            }
        })();
        return () => {
            disposed = true;
            created?.destroy();
        };
    });

    const zoom_to = (new_zoom: number): void => {
        cropper()?.zoom_to(Math.min(Math.max(new_zoom, 0), 1));
    };

    return (
        <div class="image-crop">
            <div
                class={[
                    "image-crop-area",
                    {"image-crop-user-avatar": props.target === "user_avatar"},
                ]}
            >
                {/* Cropper.js fills it, whatever its padding. */}
                <div class="image-crop-frame">
                    <img
                        ref={(element) => {
                            image = element;
                        }}
                        class="image-crop-source"
                        src={props.image.url}
                        alt=""
                    />
                </div>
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
                        zoom_to(zoom() - ZOOM_STEP);
                    }}
                />
                <input
                    type="range"
                    class="image-crop-zoom"
                    aria-label={$t({defaultMessage: "Zoom"})}
                    aria-valuetext={`${Math.round(zoom() * 100)}%`}
                    min="0"
                    max="1"
                    step="0.01"
                    value={zoom()}
                    style={{"--image-crop-zoom": String(zoom())}}
                    disabled={cropper() === undefined}
                    onInput={(event) => {
                        zoom_to(event.currentTarget.valueAsNumber);
                        flush();
                        // The image can't get smaller than the part to
                        // keep, so the zoom may not have changed.
                        event.currentTarget.valueAsNumber = zoom();
                    }}
                />
                <SettingsIconButton
                    label={$t({defaultMessage: "Zoom in"})}
                    icon={PlusIcon}
                    disabled={cropper() === undefined}
                    on_click={() => {
                        zoom_to(zoom() + ZOOM_STEP);
                    }}
                />
                <SettingsIconButton
                    label={$t({defaultMessage: "Rotate"})}
                    icon={RotateIcon}
                    disabled={cropper() === undefined}
                    on_click={() => {
                        cropper()?.turn();
                    }}
                />
            </div>
        </div>
    );
}
