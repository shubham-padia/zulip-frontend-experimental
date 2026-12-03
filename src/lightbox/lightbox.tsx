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

export type LightboxOptions = {
    media: LightboxMedia[];
    index: number;
    // An object URL for a file under /user_uploads/.
    get_upload_url: (path: string) => Promise<string>;
    // The name of who sent the message a preview is in.
    sender_full_name: (element: Element) => string | undefined;
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 8;
const ZOOM_STEP = Math.SQRT2;

// The sandbox of embedded video players, as in Zulip.
const EMBED_SANDBOX =
    "allow-forms allow-modals allow-orientation-lock allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-presentation allow-same-origin allow-scripts";

function clamp_zoom(zoom: number): number {
    return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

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
    const [zoom, set_zoom] = createSignal(1);
    const [pan, set_pan] = createSignal({x: 0, y: 0});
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
        set_zoom(1);
        set_pan({x: 0, y: 0});
        void load_full_size(media, shown_count);
    }

    function zoom_by(factor: number): void {
        const zoom_level = clamp_zoom(zoom() * factor);
        set_zoom(zoom_level);
        if (zoom_level === MIN_ZOOM) {
            set_pan({x: 0, y: 0});
        }
    }

    function reset_zoom(): void {
        set_zoom(1);
        set_pan({x: 0, y: 0});
    }

    function close(): void {
        dialog?.close();
    }

    async function open_upload(path: string, download: boolean): Promise<void> {
        const url = await props.get_upload_url(download ? download_path(path) : path);
        if (download) {
            const link = document.createElement("a");
            link.href = url;
            link.download = file_name(path);
            link.click();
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
            switch (key) {
                case "ArrowLeft":
                    show(index() - 1);
                    break;
                case "ArrowRight":
                    show(index() + 1);
                    break;
                case "Shift+Z":
                case "+":
                    zoom_by(ZOOM_STEP);
                    break;
                case "Z":
                case "-":
                    zoom_by(1 / ZOOM_STEP);
                    break;
                default:
                    close();
            }
            return true;
        },
    });

    function on_wheel(event: WheelEvent): void {
        if (current()?.kind !== "image") {
            return;
        }
        event.preventDefault();
        zoom_by(event.deltaY < 0 ? ZOOM_STEP ** 0.5 : ZOOM_STEP ** -0.5);
    }

    // A zoomed image moves with the pointer while dragged.
    function on_pointer_down(event: PointerEvent): void {
        if (zoom() === MIN_ZOOM || !(event.currentTarget instanceof HTMLElement)) {
            return;
        }
        const target = event.currentTarget;
        const start = {x: event.clientX, y: event.clientY, pan: pan()};
        target.setPointerCapture(event.pointerId);
        const move = (move_event: PointerEvent): void => {
            set_pan({
                x: start.pan.x + (move_event.clientX - start.x) / zoom(),
                y: start.pan.y + (move_event.clientY - start.y) / zoom(),
            });
        };
        const end = (): void => {
            target.removeEventListener("pointermove", move);
            target.removeEventListener("pointerup", end);
            target.removeEventListener("pointercancel", end);
        };
        target.addEventListener("pointermove", move);
        target.addEventListener("pointerup", end);
        target.addEventListener("pointercancel", end);
        event.preventDefault();
    }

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
            onClick={(event) => {
                // A click on the backdrop, outside the media and
                // controls, closes the lightbox.
                if (
                    event.target instanceof Element &&
                    (event.target === dialog || event.target.classList.contains("lightbox-stage"))
                ) {
                    close();
                }
            }}
        >
            <Show when={current()}>
                {(media) => (
                    <>
                        <header class="lightbox-header">
                            <div class="lightbox-description">
                                <span class="lightbox-title" data-tooltip={media().title}>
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
                                        disabled={zoom() === MIN_ZOOM}
                                        onClick={() => {
                                            zoom_by(1 / ZOOM_STEP);
                                        }}
                                    >
                                        {zoom_out_icon()}
                                    </button>
                                    <button
                                        type="button"
                                        class="lightbox-button lightbox-zoom-in"
                                        aria-label={$t({defaultMessage: "Zoom in"})}
                                        data-tooltip={$t({defaultMessage: "Zoom in"})}
                                        disabled={zoom() === MAX_ZOOM}
                                        onClick={() => {
                                            zoom_by(ZOOM_STEP);
                                        }}
                                    >
                                        {zoom_in_icon()}
                                    </button>
                                    <button
                                        type="button"
                                        class="lightbox-button lightbox-zoom-reset"
                                        aria-label={$t({defaultMessage: "Reset zoom"})}
                                        data-tooltip={$t({defaultMessage: "Reset zoom"})}
                                        disabled={zoom() === MIN_ZOOM}
                                        onClick={reset_zoom}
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
                                            {"lightbox-zoomed": zoom() > MIN_ZOOM},
                                        ]}
                                        onWheel={on_wheel}
                                        onPointerDown={on_pointer_down}
                                        onDblClick={() => {
                                            if (zoom() === MIN_ZOOM) {
                                                zoom_by(2);
                                            } else {
                                                reset_zoom();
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
                                                    draggable={false}
                                                    style={{
                                                        transform: `scale(${zoom()}) translate(${pan().x}px, ${pan().y}px)`,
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
                                            <Show when={item.preview_src}>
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
