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
import {create_backdrop_click} from "../layout/backdrop_click.ts";
import {reading_order_key} from "../layout/page_direction.ts";
import {download_file} from "../links.ts";
import {chevron_left_icon, chevron_right_icon} from "../rendered_markdown/dom_icons.ts";

import {LightboxButton} from "./lightbox_button.tsx";
import {LightboxHeader} from "./lightbox_header.tsx";
import type {LightboxMedia} from "./lightbox_media.ts";
import {fetch_failure_text, file_name} from "./lightbox_media.ts";
import {LightboxMediaList} from "./lightbox_media_list.tsx";
import {LightboxMediaView} from "./lightbox_media_view.tsx";
import {ZOOM_STEP, create_pan_zoom} from "./pan_zoom.ts";

export type LightboxOptions = {
    media: LightboxMedia[];
    index: number;
    // An object URL for a file under /user_uploads/.
    get_upload_url: (path: string) => Promise<string>;
    // The name of who sent the message a preview is in.
    sender_full_name: (element: Element) => string | undefined;
};

// The download link of an upload, which the server serves as an
// attachment.
function download_path(path: string): string {
    return path.replace(/^\/user_uploads\/(?!download\/)/, "/user_uploads/download/");
}

export function Lightbox(props: LightboxOptions & {on_close: () => void}): JSX.Element {
    const [index, set_index] = createSignal(props.index);
    const [full_src, set_full_src] = createSignal<string | undefined>();
    // Why the last thing the user asked for did not work. The app's
    // own notices are behind the lightbox.
    const [failure, set_failure] = createSignal<string | undefined>();
    const pan_zoom = create_pan_zoom();
    let dialog: HTMLDialogElement | undefined;
    // Counts the media shown, so that a late URL for earlier media
    // does not apply.
    let shown_count = 0;

    const current = createMemo(() => props.media[index()]);
    const sender = createMemo(() => {
        const media = current();
        return media === undefined ? undefined : props.sender_full_name(media.element);
    });

    async function load_full_size(media: LightboxMedia, count: number): Promise<void> {
        if (media.upload_path === undefined) {
            set_full_src(media.source_url);
            return;
        }
        try {
            const url = await props.get_upload_url(media.upload_path);
            if (count === shown_count) {
                set_full_src(url);
            }
        } catch {
            // The preview of an image stays.
            if (count === shown_count && !(media.kind === "image" && media.preview_src)) {
                set_failure(fetch_failure_text(media.upload_path));
            }
        }
    }

    function show(new_index: number): void {
        const media = props.media[new_index];
        if (media === undefined) {
            return;
        }
        shown_count += 1;
        set_index(new_index);
        set_full_src(undefined);
        set_failure(undefined);
        pan_zoom.reset();
        void load_full_size(media, shown_count);
    }

    function close(): void {
        dialog?.close();
    }

    async function open_upload(path: string, download: boolean): Promise<void> {
        const count = shown_count;
        set_failure(undefined);
        let url: string;
        try {
            url = await props.get_upload_url(download ? download_path(path) : path);
        } catch {
            if (count === shown_count) {
                set_failure(fetch_failure_text(path));
            }
            return;
        }
        if (download) {
            download_file(url, file_name(path));
        } else {
            window.open(url, "_blank", "noopener,noreferrer");
        }
    }

    function open_original(): void {
        const media = current();
        if (media === undefined) {
            return;
        }
        if (media.upload_path === undefined) {
            window.open(media.url, "_blank", "noopener,noreferrer");
        } else {
            void open_upload(media.upload_path, false);
        }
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
            void load_full_size(media, shown_count);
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
                            on_download={(path) => {
                                void open_upload(path, true);
                            }}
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
                                full_src={full_src()}
                                failed={failure() !== undefined}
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
                            <div class="toast-region lightbox-notice" role="status">
                                <Show when={failure()}>
                                    {(text) => (
                                        <div class="toast">
                                            <span class="toast-text">{text()}</span>
                                        </div>
                                    )}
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
