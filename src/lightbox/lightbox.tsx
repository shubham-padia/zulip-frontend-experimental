// The lightbox: a full-window viewer for the images and videos of
// messages, as in zulip/zulip's web/src/lightbox.ts (Apache-2.0), in
// Frosted's glass. It is a modal <dialog>, so focus stays inside it
// and returns to the message when it closes.

import "../controls/toast.css";
import "./lightbox.css";

import type {JSX} from "@solidjs/web";
import {render} from "@solidjs/web";
import {Show, createMemo, createSignal, flush, onSettled} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {CircleAlertIcon} from "../icons.tsx";
import {create_backdrop_click} from "../layout/backdrop_click.ts";
import {reading_order_key} from "../layout/page_direction.ts";
import {chevron_left_icon, chevron_right_icon} from "../rendered_markdown/dom_icons.ts";
import {on_leave_view} from "../routing/on_leave_view.ts";

import {LightboxButton} from "./lightbox_button.tsx";
import {LightboxHeader} from "./lightbox_header.tsx";
import type {LightboxMedia} from "./lightbox_media.ts";
import {file_name} from "./lightbox_media.ts";
import {LightboxMediaList} from "./lightbox_media_list.tsx";
import {LightboxMediaView} from "./lightbox_media_view.tsx";
import {ZOOM_STEP, create_pan_zoom} from "./pan_zoom.ts";

export type LightboxOptions = {
    media: LightboxMedia[];
    index: number;
    // The name of who sent the message a preview is in.
    sender_full_name: (element: Element) => string | undefined;
};

export function Lightbox(props: LightboxOptions & {on_close: () => void}): JSX.Element {
    const [index, set_index] = createSignal(props.index);
    const pan_zoom = create_pan_zoom();
    let dialog: HTMLDialogElement | undefined;
    // The full-size image, once it has loaded.
    const [loaded_src, set_loaded_src] = createSignal<string | undefined>();
    const [failed_media, set_failed_media] = createSignal<LightboxMedia | undefined>();

    const current = createMemo(() => props.media[index()]);
    const sender = createMemo(() => {
        const media = current();
        return media === undefined ? undefined : props.sender_full_name(media.element);
    });

    function load_full_size(media: LightboxMedia): void {
        if (media.kind !== "image") {
            return;
        }
        const image = new Image();
        image.addEventListener("load", () => {
            if (current() === media) {
                set_loaded_src(media.full_src);
            }
        });
        image.addEventListener("error", () => {
            // The preview of the image stays, if there is one.
            if (
                media.preview_src === undefined ||
                media.element.classList.contains("media-failed")
            ) {
                set_failed_media(media);
            }
        });
        image.src = media.full_src;
    }

    function show(new_index: number): void {
        const media = props.media[new_index];
        if (media === undefined) {
            return;
        }
        set_index(new_index);
        set_loaded_src(undefined);
        set_failed_media(undefined);
        pan_zoom.reset();
        load_full_size(media);
    }

    function close(): void {
        dialog?.close();
    }

    on_leave_view(close);

    function open_original(): void {
        const media = current();
        if (media === undefined) {
            return;
        }
        window.open(media.url, "_blank", "noopener,noreferrer");
    }

    // The lightbox's keys, as in Zulip's hotkey.ts, go to it before
    // any other handler while it is open.
    use_hotkeys({
        keys: ["ArrowLeft", "ArrowRight", "Shift+Z", "+", "Z", "-", "V", "Shift+V"],
        priority: hotkey_priority.overlay,
        overlay: () => dialog,
        run(key) {
            switch (reading_order_key(key)) {
                case "ArrowLeft":
                    show(index() - 1);
                    break;
                case "ArrowRight":
                    show(index() + 1);
                    break;
                case "Shift+Z":
                case "+":
                    pan_zoom.zoom_by(ZOOM_STEP);
                    break;
                case "Z":
                case "-":
                    pan_zoom.zoom_by(1 / ZOOM_STEP);
                    break;
                default:
                    close();
            }
            return true;
        },
    });

    onSettled(() => {
        if (typeof dialog?.showModal === "function") {
            dialog.showModal();
        }
        const media = current();
        if (media !== undefined) {
            load_full_size(media);
        }
    });

    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="lightbox"
            aria-label={$t({defaultMessage: "Media viewer"})}
            onClose={() => {
                props.on_close();
            }}
            // Outside the media and controls.
            {...create_backdrop_click(
                () => {
                    close();
                },
                ({target}) =>
                    target === dialog ||
                    (target instanceof Element && target.classList.contains("lightbox-stage")),
            )}
        >
            <Show when={current()}>
                {(media) => (
                    <>
                        <LightboxHeader
                            media={media()}
                            sender={sender()}
                            pan_zoom={pan_zoom}
                            on_open={open_original}
                            on_close={close}
                        />
                        <div class="lightbox-stage">
                            <LightboxButton
                                class="lightbox-arrow lightbox-arrow-prev"
                                label={$t({defaultMessage: "Previous"})}
                                icon={chevron_left_icon}
                                disabled={index() === 0}
                                on_click={() => {
                                    show(index() - 1);
                                }}
                            />
                            <LightboxMediaView
                                media={media()}
                                loaded_src={loaded_src()}
                                failed={failed_media() === media()}
                                on_video_error={() => {
                                    set_failed_media(media());
                                }}
                                pan_zoom={pan_zoom}
                            />
                            <LightboxButton
                                class="lightbox-arrow lightbox-arrow-next"
                                label={$t({defaultMessage: "Next"})}
                                icon={chevron_right_icon}
                                disabled={index() === props.media.length - 1}
                                on_click={() => {
                                    show(index() + 1);
                                }}
                            />
                            {/* The app's own notices are behind the
                                lightbox. */}
                            <div class="toast-region lightbox-notice" role="status">
                                <Show when={failed_media() === media()}>
                                    <div class="toast">
                                        <CircleAlertIcon class="toast-icon toast-icon-failed" />
                                        <span class="toast-text">
                                            {$t(
                                                {defaultMessage: "Could not fetch {file_name}."},
                                                {file_name: file_name(media().url)},
                                            )}
                                        </span>
                                    </div>
                                </Show>
                            </div>
                        </div>
                        <Show when={props.media.length > 1}>
                            <LightboxMediaList
                                media={props.media}
                                index={index()}
                                on_choose={show}
                            />
                        </Show>
                    </>
                )}
            </Show>
        </dialog>
    );
}

// Opens the lightbox over the whole app. It renders apart from the
// app's tree and goes away when closed.
export function open_lightbox(options: LightboxOptions): void {
    const container = document.createElement("div");
    document.body.append(container);
    const dispose = render(
        () => (
            <Lightbox
                {...options}
                on_close={() => {
                    queueMicrotask(() => {
                        dispose();
                        container.remove();
                    });
                }}
            />
        ),
        container,
    );
    flush();
}
