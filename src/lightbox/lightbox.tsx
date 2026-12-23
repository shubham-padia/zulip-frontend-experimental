// The lightbox: a full-window viewer for the images and videos of
// messages, as in zulip/zulip's web/src/lightbox.ts (Apache-2.0), in
// Frosted's glass. It is a modal <dialog>, so focus stays inside it
// and returns to the message when it closes.

import "./lightbox.css";

import type {JSX} from "@solidjs/web";
import {render} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, flush, onSettled} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {create_backdrop_click} from "../layout/backdrop_click.ts";
import {reading_order_key} from "../layout/page_direction.ts";
import {download_file} from "../links.ts";
import {
    chevron_left_icon,
    chevron_right_icon,
    close_icon,
    download_icon,
    external_link_icon,
    zoom_in_icon,
    zoom_out_icon,
    zoom_reset_icon,
} from "../rendered_markdown/dom_icons.ts";

import type {LightboxMedia} from "./lightbox_media.ts";
import {MAX_ZOOM, MIN_ZOOM, ZOOM_STEP, create_pan_zoom} from "./pan_zoom.ts";

export type LightboxOptions = {
    media: LightboxMedia[];
    index: number;
    // An object URL for a file under /user_uploads/.
    get_upload_url: (path: string) => Promise<string>;
    // The name of who sent the message a preview is in.
    sender_full_name: (element: Element) => string | undefined;
};

// The sandbox of embedded video players, as in Zulip.
const EMBED_SANDBOX =
    "allow-forms allow-modals allow-orientation-lock allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-presentation allow-same-origin allow-scripts";

// The download link of an upload, which the server serves as an
// attachment.
function download_path(path: string): string {
    return path.replace(/^\/user_uploads\/(?!download\/)/, "/user_uploads/download/");
}

function file_name(path: string): string {
    return decodeURIComponent(path.slice(path.lastIndexOf("/") + 1));
}

export function Lightbox(props: LightboxOptions & {on_close: () => void}): JSX.Element {
    const [index, set_index] = createSignal(props.index);
    const [full_src, set_full_src] = createSignal<string | undefined>();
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
            // The preview stays.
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
        pan_zoom.reset();
        void load_full_size(media, shown_count);
    }

    function close(): void {
        dialog?.close();
    }

    async function open_upload(path: string, download: boolean): Promise<void> {
        const url = await props.get_upload_url(download ? download_path(path) : path);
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
                        <header class="lightbox-header">
                            <div class="lightbox-description">
                                <span
                                    dir="auto"
                                    class="lightbox-title"
                                    data-tooltip={media().title}
                                    data-tooltip-note={
                                        file_name(media().url) === media().title
                                            ? undefined
                                            : $t(
                                                  {defaultMessage: "File name: {filename}"},
                                                  {filename: file_name(media().url)},
                                              )
                                    }
                                >
                                    {media().title}
                                </span>
                                <Show when={sender()}>
                                    {(name) => (
                                        <span class="lightbox-sender">
                                            {$t(
                                                {defaultMessage: "Shared by {name}"},
                                                {name: name()},
                                            )}
                                        </span>
                                    )}
                                </Show>
                            </div>
                            <div class="lightbox-actions">
                                <Show when={media().kind === "image"}>
                                    <button
                                        type="button"
                                        class="lightbox-button lightbox-zoom-out"
                                        aria-label={$t({defaultMessage: "Zoom out"})}
                                        data-tooltip={$t({defaultMessage: "Zoom out"})}
                                        disabled={pan_zoom.zoom() === MIN_ZOOM}
                                        onClick={() => {
                                            pan_zoom.zoom_by(1 / ZOOM_STEP);
                                        }}
                                    >
                                        {zoom_out_icon()}
                                    </button>
                                    <button
                                        type="button"
                                        class="lightbox-button lightbox-zoom-in"
                                        aria-label={$t({defaultMessage: "Zoom in"})}
                                        data-tooltip={$t({defaultMessage: "Zoom in"})}
                                        disabled={pan_zoom.zoom() === MAX_ZOOM}
                                        onClick={() => {
                                            pan_zoom.zoom_by(ZOOM_STEP);
                                        }}
                                    >
                                        {zoom_in_icon()}
                                    </button>
                                    <button
                                        type="button"
                                        class="lightbox-button lightbox-zoom-reset"
                                        aria-label={$t({defaultMessage: "Reset zoom"})}
                                        data-tooltip={$t({defaultMessage: "Reset zoom"})}
                                        disabled={pan_zoom.is_reset()}
                                        onClick={pan_zoom.reset}
                                    >
                                        {zoom_reset_icon()}
                                    </button>
                                    <span class="lightbox-separator" aria-hidden="true" />
                                </Show>
                                <button
                                    type="button"
                                    class="lightbox-button lightbox-open"
                                    aria-label={$t({defaultMessage: "Open"})}
                                    data-tooltip={$t({defaultMessage: "Open"})}
                                    onClick={open_original}
                                >
                                    {external_link_icon()}
                                </button>
                                <Show when={media().upload_path}>
                                    {(path) => (
                                        <button
                                            type="button"
                                            class="lightbox-button lightbox-download"
                                            aria-label={$t({defaultMessage: "Download"})}
                                            data-tooltip={$t({defaultMessage: "Download"})}
                                            onClick={() => {
                                                void open_upload(path(), true);
                                            }}
                                        >
                                            {download_icon()}
                                        </button>
                                    )}
                                </Show>
                                <button
                                    type="button"
                                    class="lightbox-button lightbox-close"
                                    aria-label={$t({defaultMessage: "Close"})}
                                    data-tooltip={$t({defaultMessage: "Close"})}
                                    data-tooltip-hotkey="Esc"
                                    onClick={close}
                                    autofocus
                                >
                                    {close_icon()}
                                </button>
                            </div>
                        </header>
                        <div class="lightbox-stage">
                            <button
                                type="button"
                                class="lightbox-arrow lightbox-arrow-prev"
                                aria-label={$t({defaultMessage: "Previous"})}
                                data-tooltip={$t({defaultMessage: "Previous"})}
                                disabled={index() === 0}
                                onClick={() => {
                                    show(index() - 1);
                                }}
                            >
                                {chevron_left_icon()}
                            </button>
                            <Switch>
                                <Match when={media().kind === "image"}>
                                    <div
                                        class={[
                                            "lightbox-image-frame",
                                            {"lightbox-moving": pan_zoom.moving()},
                                        ]}
                                        onWheel={pan_zoom.on_wheel}
                                        onPointerDown={pan_zoom.on_pointer_down}
                                        onPointerMove={pan_zoom.on_pointer_move}
                                        onPointerUp={pan_zoom.on_pointer_end}
                                        onPointerCancel={pan_zoom.on_pointer_end}
                                        onDblClick={() => {
                                            if (pan_zoom.is_reset()) {
                                                pan_zoom.zoom_by(2);
                                            } else {
                                                pan_zoom.reset();
                                            }
                                        }}
                                    >
                                        <Show
                                            when={full_src() ?? media().preview_src}
                                            fallback={
                                                <span
                                                    class="lightbox-loading"
                                                    role="status"
                                                    aria-label={$t({
                                                        defaultMessage: "Loading…",
                                                    })}
                                                />
                                            }
                                        >
                                            {(src) => (
                                                <img
                                                    class="lightbox-image"
                                                    src={src()}
                                                    alt={media().title}
                                                    draggable="false"
                                                    style={{
                                                        transform: pan_zoom.transform(),
                                                    }}
                                                />
                                            )}
                                        </Show>
                                    </div>
                                </Match>
                                <Match when={media().kind === "video"}>
                                    <Show
                                        when={full_src()}
                                        fallback={
                                            <span
                                                class="lightbox-loading"
                                                role="status"
                                                aria-label={$t({defaultMessage: "Loading…"})}
                                            />
                                        }
                                    >
                                        {(src) => (
                                            <video
                                                class="lightbox-video"
                                                src={src()}
                                                controls
                                                autoplay
                                            />
                                        )}
                                    </Show>
                                </Match>
                                <Match when={media().embed_url}>
                                    {(url) => (
                                        <div class="lightbox-player">
                                            <iframe
                                                class="lightbox-player-frame"
                                                src={url()}
                                                title={media().title}
                                                sandbox={EMBED_SANDBOX}
                                                allow="fullscreen"
                                            />
                                        </div>
                                    )}
                                </Match>
                            </Switch>
                            <button
                                type="button"
                                class="lightbox-arrow lightbox-arrow-next"
                                aria-label={$t({defaultMessage: "Next"})}
                                data-tooltip={$t({defaultMessage: "Next"})}
                                disabled={index() === props.media.length - 1}
                                onClick={() => {
                                    show(index() + 1);
                                }}
                            >
                                {chevron_right_icon()}
                            </button>
                        </div>
                        <Show when={props.media.length > 1}>
                            <div
                                class="lightbox-media-list"
                                role="group"
                                aria-label={$t({defaultMessage: "Media in this view"})}
                            >
                                <For each={props.media}>
                                    {(item, item_index) => (
                                        <button
                                            type="button"
                                            class={[
                                                "lightbox-media-list-item",
                                                {
                                                    "lightbox-media-list-item-selected":
                                                        item_index() === index(),
                                                },
                                            ]}
                                            aria-label={item.title}
                                            aria-current={
                                                item_index() === index() ? "true" : undefined
                                            }
                                            onClick={() => {
                                                show(item_index());
                                            }}
                                        >
                                            <Show
                                                when={item.preview_src}
                                                fallback={
                                                    <Show when={item.preview_video_src}>
                                                        {(src) => (
                                                            <video
                                                                class="lightbox-media-list-image"
                                                                src={src()}
                                                                preload="metadata"
                                                                muted
                                                            />
                                                        )}
                                                    </Show>
                                                }
                                            >
                                                {(src) => (
                                                    <img
                                                        class="lightbox-media-list-image"
                                                        src={src()}
                                                        alt=""
                                                    />
                                                )}
                                            </Show>
                                        </button>
                                    )}
                                </For>
                            </div>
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
